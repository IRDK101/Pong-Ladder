import { describe, expect, it, vi } from 'vitest';
import { makeConfig } from '../src/config';
import { CpuController } from '../src/game/ai';
import { Game, genericRoster, idleInput, packCups, unpackCups, type NetState } from '../src/game/game';
import { MatchLink, type RoomLike, type RoomPeer } from '../src/net/online';

const seeded = (seed: number) => () => ((seed = (seed * 16807) % 2147483647), seed / 2147483647);

/**
 * Two pages sharing a room: each page's presence is its own card. A write shows on the writer's
 * page at once and reaches the other page when the test calls `arrive()` (the network hop).
 */
function twoPages(): { host: RoomLike; guest: RoomLike; arrive: () => void } {
  const sent: Record<string, Record<string, unknown>> = { host: {}, guest: {} };
  // What each page currently sees of each card.
  const seen: Record<string, Record<string, Record<string, unknown>>> = { host: { host: {}, guest: {} }, guest: { host: {}, guest: {} } };
  const handlers: Record<string, ((c: { peers: readonly RoomPeer[]; left: readonly RoomPeer[] }) => void)[]> = { host: [], guest: [] };
  const peersFor = (me: string): RoomPeer[] => Object.keys(sent).map((p) => ({ peer: p, by: p, isMe: p === me, sameTab: p === me, presence: seen[me][p] }));
  const tell = (me: string) => handlers[me].forEach((h) => h({ peers: peersFor(me), left: [] }));
  const page = (me: string): RoomLike => ({
    async presence(patch) {
      const next = { ...sent[me] };
      for (const [k, v] of Object.entries(patch)) if (v === null) delete next[k];
      else next[k] = JSON.parse(JSON.stringify(v));
      sent[me] = next;
      seen[me][me] = next;
      tell(me);
    },
    peers: () => peersFor(me),
    onPeers(h) {
      handlers[me].push(h);
      return () => void (handlers[me] = handlers[me].filter((x) => x !== h));
    },
    connected: () => true,
  });
  const arrive = () => {
    for (const me of ['host', 'guest']) {
      const other = me === 'host' ? 'guest' : 'host';
      if (seen[me][other] !== sent[other]) {
        seen[me][other] = sent[other];
        tell(me);
      }
    }
  };
  return { host: page('host'), guest: page('guest'), arrive };
}

describe('online: what travels', () => {
  it('cups pack small and come back the same', () => {
    const g = new Game(makeConfig({ teamSize: 1 }), seeded(3), genericRoster(1));
    const cups = g.engine.peek().cups;
    cups.A[0].state = 'removed';
    cups.B[2].state = 'half';
    for (const t of ['A', 'B'] as const) {
      const back = unpackCups(t, packCups(cups[t]));
      expect(back.map((c) => [c.id, c.team, c.state])).toEqual(cups[t].map((c) => [c.id, c.team, c.state]));
      back.forEach((c, i) => {
        expect(c.x).toBeCloseTo(cups[t][i].x, 4);
        expect(c.y).toBeCloseTo(cups[t][i].y, 4);
      });
    }
    expect(unpackCups('A', '')).toEqual([]);
  });

  it('a packed update is much smaller, and a guest reads packed and whole updates alike', () => {
    const cfg = makeConfig({ teamSize: 1 });
    const host = new Game(cfg, seeded(5), genericRoster(1));
    const a = new CpuController('A', 'hard', seeded(6));
    const b = new CpuController('B', 'hard', seeded(7));
    for (let f = 0; f < 60 * 20; f++) host.update(1 / 60, { A: a.input(host), B: b.input(host) });
    const whole = JSON.parse(JSON.stringify(host.netState())) as NetState;
    const packed = JSON.parse(JSON.stringify(host.netState(true))) as NetState;
    expect(JSON.stringify(packed).length).toBeLessThan(JSON.stringify(whole).length * 0.7);
    const g1 = new Game(cfg, seeded(8), genericRoster(1));
    const g2 = new Game(cfg, seeded(8), genericRoster(1));
    g1.applyNet(whole, 'B');
    g2.applyNet(packed, 'B');
    const strip = (g: Game) => g.engine.peek().cups.A.concat(g.engine.peek().cups.B).map((c) => `${c.id}${c.team}${c.state}${c.x.toFixed(4)}${c.y.toFixed(4)}`);
    expect(strip(g2)).toEqual(strip(g1));
    expect(strip(g1)).toEqual(strip(host));
  });

  it('each device’s own greeting stays on that device', () => {
    const g = new Game(makeConfig({ teamSize: 1 }), seeded(9), genericRoster(1));
    g.messages.push({ text: 'Online vs Bo: you are Team A', time: g.time, local: true });
    g.messages.push({ text: 'A call', time: g.time });
    expect(g.netState().msg.map((m) => m.text)).toEqual(['A call']);
  });
});

describe('online: the link', () => {
  it('both sides measure the ping, cups go packed only to a guest that reads them, and a tapped penalty cup reaches the host', () => {
    // A clock the test moves; the "network" delivers when the test calls arrive().
    let clock = 1000;
    const spy = vi.spyOn(performance, 'now').mockImplementation(() => clock);
    const room = twoPages();
    const host = new MatchLink(room.host, 'host', 'guest', 'm1');
    const guest = new MatchLink(room.guest, 'guest', 'host', 'm1');
    room.arrive();
    const g = new Game(makeConfig({ teamSize: 1 }), seeded(4), genericRoster(1));
    let packs: boolean[] = [];
    let built = 0;
    const make = (pack: boolean) => (built++, packs.push(pack), g.netState(pack));
    const keys = { up: false, down: false, left: false, right: false, style: 0 as const, aim: { x: 0, y: 0 } };
    // Before the guest has said anything, the host sends cups whole.
    host.sendState(make, clock, true);
    expect(packs).toEqual([false]);
    // A send that isn't due builds nothing.
    clock += 10;
    host.sendState(make, clock);
    expect(built).toBe(1);
    room.arrive();
    expect(guest.net).not.toBeNull();
    // Guest → host takes 40 ms; the host holds it 30 ms; host → guest takes 40 ms: an 80 ms round trip.
    clock = 2000;
    guest.sendInput(keys, clock, true);
    clock = 2040;
    room.arrive();
    // That input also echoed the host's first update (out at 1000, seen at 1010, back at 2040, held
    // 990 ms by the guest): the host's own round trip, 10 + 40 ms.
    expect(host.rtt).toBeCloseTo(50, 6);
    clock = 2070;
    packs = [];
    host.sendState(make, clock, true);
    expect(packs).toEqual([true]); // this guest reads packed cups
    clock = 2110;
    room.arrive();
    expect(typeof guest.net!.st.cups.A).toBe('string');
    expect(guest.rtt).toBeCloseTo(80, 6);
    // The host's next sample: its stamp comes back from the guest (who held it 20 ms), 80 ms in
    // all; the estimate is smoothed (0.8 × 50 + 0.2 × 80).
    clock = 2130;
    guest.sendInput(keys, clock, true);
    clock = 2170;
    room.arrive();
    expect(host.rtt).toBeCloseTo(56, 6);
    spy.mockRestore();
    // The guest taps a penalty cup: the host gets it once.
    guest.event('cup', { c: 'r1c0' });
    guest.sendInput(keys, 3100, true);
    room.arrive();
    host.hostInput(idleInput());
    expect(host.takeCup()).toBe('r1c0');
    expect(host.takeCup()).toBeNull();
  });
});

describe('online: the host’s view', () => {
  it('a late hit from the other device glides on the host’s screen instead of jumping', () => {
    const cfg = makeConfig({ teamSize: 1 });
    const host = new Game(cfg, seeded(11), genericRoster(1));
    host.rewindable = true;
    const server = host.engine.peek().server.team;
    const other = server === 'A' ? 'B' : 'A';
    // The server plays on the other device, about 75 ms away.
    host.remoteAim[server] = true;
    host.remoteDelay = 0.075;
    const step = (inp: ReturnType<typeof idleInput>) => host.update(1 / 60, { [server]: inp, [other]: idleInput() } as never);
    step({ ...idleInput(), hit: true }); // toss
    for (let i = 0; i < 12; i++) step(idleInput());
    // While their swing is due, the drawn ball runs a little behind.
    expect(host.remoteLag).toBeGreaterThan(0);
    const at = host.time;
    for (let i = 0; i < 9; i++) step(idleInput());
    const shownBefore = host.ballShown();
    const posBefore = { ...host.ball.pos };
    step({ ...idleInput(), hit: true, q: 0.9, off: 0.01, at }); // the press, 150 ms late
    const shownAfter = host.ballShown();
    const moved = (p: { x: number; y: number; z: number }, q: { x: number; y: number; z: number }) => Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z);
    // The ball itself is now well along its new flight; the drawn one hardly moved this frame.
    expect(moved(host.ball.pos, posBefore)).toBeGreaterThan(0.15);
    expect(moved(shownAfter, shownBefore)).toBeLessThan(0.06);
    // ...and it catches up within a few tenths of a second.
    for (let i = 0; i < 25; i++) step(idleInput());
    expect(moved(host.ballShown(), host.ball.pos)).toBeLessThan(0.01);
  });
});
