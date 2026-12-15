import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createMatch,
  command,
  step,
  supply,
  add,
  save,
  load,
  replay,
  pathfind,
  canSee,
  fogAt,
} from "../build/engine.js";
const run = (s, n) => {
  for (let i = 0; i < n; i++) step(s);
};
test("invalid construction spends nothing; cancellation refunds 75 percent", () => {
  const s = createMatch();
  const w = s.entities.find((e) => e.kind === "worker");
  const before = s.ore[0];
  assert.equal(
    command(s, { type: "build", ids: [w.id], kind: "pylon", x: 3, y: 10 }),
    false,
  );
  assert.equal(s.ore[0], before);
  assert.equal(
    command(s, { type: "build", ids: [w.id], kind: "pylon", x: 8, y: 9 }),
    true,
  );
  const b = s.entities.at(-1);
  assert.equal(s.ore[0], 250);
  command(s, { type: "cancel", ids: [b.id] });
  assert.equal(s.ore[0], 302);
});
test("worker construction completes and increases supply", () => {
  const s = createMatch();
  command(s, {
    type: "build",
    ids: [s.entities.find((e) => e.kind === "worker").id],
    kind: "pylon",
    x: 8,
    y: 9,
  });
  run(s, 140);
  assert.equal(supply(s, 0).cap, 18);
});
test("queues reserve supply and reject overflow without charging", () => {
  const s = createMatch();
  s.ore[0] = 1000;
  s.gas[0] = 100;
  const f = s.entities.find((e) => e.team === 0 && e.kind === "foundry");
  command(s, { type: "train", ids: [f.id], kind: "mortar" });
  const before = s.ore[0];
  assert.equal(
    command(s, { type: "train", ids: [f.id], kind: "mortar" }),
    false,
  );
  assert.equal(s.ore[0], before);
  assert.equal(supply(s, 0).used, 8);
  command(s, { type: "cancel", ids: [f.id] });
  assert.equal(s.ore[0], 975);
  assert.equal(supply(s, 0).used, 5);
});
test("production pays once and spawns in accessible space", () => {
  const s = createMatch();
  const f = s.entities.find((e) => e.team === 0 && e.kind === "foundry");
  command(s, { type: "train", ids: [f.id], kind: "dart" });
  run(s, 45);
  assert.equal(
    s.entities.filter((e) => e.team === 0 && e.kind === "dart").length,
    2,
  );
  assert.equal(s.ore[0], 275);
  assert.equal(f.queue.length, 0);
});
test("unreachable destination and repeated stop do not trap units", () => {
  const s = createMatch();
  const d = s.entities.find((e) => e.team === 0 && e.kind === "dart");
  assert.deepEqual(pathfind(s, d, { x: 15, y: 2 }), []);
  assert.equal(command(s, { type: "order", ids: [d.id], x: 15, y: 2 }), false);
  command(s, { type: "order", ids: [d.id], x: 9, y: 10 });
  run(s, 40);
  assert.ok(d.x > 7);
  command(s, { type: "stop", ids: [d.id] });
  command(s, { type: "stop", ids: [d.id] });
  const x = d.x;
  run(s, 10);
  assert.equal(d.x, x);
});
test("counter roles inflict greater damage against their preferred targets", () => {
  const damage = (kind, target) => {
    const s = createMatch();
    s.entities = [];
    add(s, "core", 0, 3, 10);
    add(s, "core", 1, 29, 10);
    const a = add(s, kind, 0, 10, 10),
      b = add(s, target, 1, 11, 10);
    command(s, { type: "order", ids: [a.id], target: b.id });
    step(s);
    return [b.hp, b.kind];
  };
  assert.equal(damage("dart", "mortar")[0], 78.8);
  assert.equal(damage("bulwark", "dart")[0], 56.599999999999994);
  assert.equal(damage("mortar", "bulwark")[0], 142.2);
});
test("relay grants victory only for uncontested combat presence", () => {
  const s = createMatch("training");
  s.entities = s.entities.filter((e) => e.kind === "core");
  add(s, "worker", 0, 16, 10);
  run(s, 20);
  assert.equal(s.relay[0], 0);
  const d = add(s, "dart", 0, 16, 10),
    enemy = add(s, "bulwark", 1, 16, 11);
  run(s, 10);
  assert.equal(s.relay[0], 0);
  s.entities = s.entities.filter((e) => e.id !== enemy.id);
  d.hp = 80;
  run(s, 610);
  assert.equal(s.winner, 0);
});
test("death releases queue supply and own core death causes defeat", () => {
  const s = createMatch();
  const f = s.entities.find((e) => e.team === 0 && e.kind === "foundry");
  command(s, { type: "train", ids: [f.id], kind: "mortar" });
  f.hp = 0;
  step(s);
  assert.equal(supply(s, 0).used, 5);
  s.entities.find((e) => e.team === 0 && e.kind === "core").hp = 0;
  step(s);
  assert.equal(s.winner, 1);
  const tick = s.tick;
  step(s);
  assert.equal(s.tick, tick);
});
test("AI harvests, trains, expands and contests relay", () => {
  const s = createMatch();
  run(s, 900);
  assert.ok(s.nodes[1].amount < 1800);
  assert.ok(s.entities.some((e) => e.team === 1 && e.kind === "pylon"));
  assert.ok(
    s.entities.filter(
      (e) => e.team === 1 && ["dart", "mortar", "bulwark"].includes(e.kind),
    ).length > 2,
  );
  assert.ok(s.relay[1] > 0);
});
test("save roundtrip keeps pending production and orders deterministic", () => {
  const s = createMatch();
  const f = s.entities.find((e) => e.team === 0 && e.kind === "foundry");
  command(s, { type: "train", ids: [f.id], kind: "dart" });
  command(s, {
    type: "order",
    ids: s.entities
      .filter((e) => e.team === 0 && e.kind === "worker")
      .map((e) => e.id),
    target: 1001,
  });
  run(s, 25);
  const other = load(save(s));
  run(s, 200);
  run(other, 200);
  assert.equal(save(other), save(s));
  assert.throws(() => load('{"version":2}'));
});
test("command replay reproduces whole match state", () => {
  const s = createMatch();
  command(s, {
    type: "order",
    ids: [s.entities.find((e) => e.team === 0 && e.kind === "dart").id],
    x: 16,
    y: 10,
    attack: true,
  });
  run(s, 900);
  const r = replay(s);
  while (r.state.tick < r.end && r.state.winner === null) {
    while (r.index < r.log.length && r.log[r.index].tick === r.state.tick)
      command(r.state, r.log[r.index++].command, 0, false);
    step(r.state);
  }
  assert.deepEqual(r.state.entities, s.entities);
  assert.deepEqual(r.state.relay, s.relay);
});
test("long unattended simulation reaches defeat without nonfinite coordinates", () => {
  const s = createMatch();
  run(s, 12000);
  assert.equal(s.winner, 1);
  assert.ok(
    s.entities.every((e) => Number.isFinite(e.x) && Number.isFinite(e.y)),
  );
});
test("coincident units separate after production and never remain stacked", () => {
  const s = createMatch();
  const a = add(s, "dart", 0, 8, 10),
    b = add(s, "dart", 0, 8, 10);
  run(s, 20);
  assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > 0.4);
});
test("malformed saved histories, orders and cargo are rejected", () => {
  for (const mutate of [
    (s) => (s.log = [null]),
    (s) => (s.entities[0].cargo = -1),
    (s) =>
      (s.entities[0].order = { mode: "oops", x: 1, y: 1, path: [], retry: 0 }),
    (s) => (s.log = [{ tick: 0, command: { type: "oops", ids: [] } }]),
  ]) {
    const s = createMatch();
    mutate(s);
    assert.throws(() => load(save(s)));
  }
});
test("seeded interrupted campaigns stay valid through orders, refunds, saves and replay", () => {
  for (let seed = 1; seed <= 30; seed++) {
    const s = createMatch(seed % 2 ? "training" : "standard");
    let rng = seed;
    const random = () => {
      rng = (rng * 1664525 + 1013904223) >>> 0;
      return rng / 4294967296;
    };
    for (let t = 0; t < 1600 && s.winner === null; t++) {
      if (t % 17 === 0) {
        const own = s.entities.filter((e) => e.team === 0),
          e = own[Math.floor(random() * own.length)];
        if (e) {
          const choice = Math.floor(random() * 5);
          const c =
            choice === 0
              ? { type: "stop", ids: [e.id] }
              : choice === 1
                ? { type: "cancel", ids: [e.id] }
                : choice === 2
                  ? {
                      type: "train",
                      ids: [e.id],
                      kind: ["worker", "dart", "bulwark", "mortar"][
                        Math.floor(random() * 4)
                      ],
                    }
                  : choice === 3
                    ? {
                        type: "build",
                        ids: [e.id],
                        kind: "pylon",
                        x: 2 + Math.floor(random() * 27),
                        y: 2 + Math.floor(random() * 15),
                      }
                    : {
                        type: "order",
                        ids: [e.id],
                        x: 2 + random() * 27,
                        y: 2 + random() * 15,
                        attack: true,
                      };
          command(s, c);
        }
      }
      step(s);
      if (t % 100 === 0) assert.equal(save(load(save(s))), save(s));
      assert.ok(s.ore.every((n) => n >= 0));
      assert.ok(s.nodes.every((n) => n.amount >= 0));
    }
    const r = replay(s);
    while (r.state.tick < s.tick && r.state.winner === null) {
      while (r.index < r.log.length && r.log[r.index].tick === r.state.tick)
        command(r.state, r.log[r.index++].command, 0, false);
      step(r.state);
    }
    assert.deepEqual(r.state.entities, s.entities);
  }
});
test("save validation rejects inherited prototype names as unit kinds", () => {
  for (const mutate of [
    (s) => (s.entities[0].kind = "toString"),
    (s) => (s.entities[0].queue = ["constructor"]),
    (s) =>
      (s.log = [
        { tick: 0, command: { type: "train", ids: [], kind: "__proto__" } },
      ]),
  ]) {
    const s = createMatch();
    mutate(s);
    assert.throws(() => load(save(s)));
  }
});
test("gas gathering gates mortars, refunds both resources, and survives saves", () => {
  const s = createMatch(),
    worker = s.entities.find((e) => e.team === 0 && e.kind === "worker");
  const gas = s.nodes.find((n) => n.kind === "gas" && n.x < 16),
    f = s.entities.find((e) => e.team === 0 && e.kind === "foundry");
  assert.equal(
    command(s, { type: "train", ids: [f.id], kind: "mortar" }),
    false,
  );
  assert.equal(
    command(s, { type: "order", ids: [worker.id], target: gas.id }),
    true,
  );
  run(s, 600);
  assert.ok(s.gas[0] >= 25);
  const ore = s.ore[0],
    fuel = s.gas[0];
  assert.equal(
    command(s, { type: "train", ids: [f.id], kind: "mortar" }),
    true,
  );
  assert.equal(s.gas[0], fuel - 25);
  command(s, { type: "cancel", ids: [f.id] });
  assert.equal(s.ore[0], ore - 25);
  assert.equal(s.gas[0], fuel - 7);
  const restored = load(save(s));
  assert.equal(restored.economy, "gas");
  assert.deepEqual(restored.gas, s.gas);
});
test("AI collects gas and can produce a mortar without privileged resources", () => {
  const s = createMatch();
  run(s, 700);
  assert.ok(
    s.entities.some((e) => e.team === 1 && e.kind === "mortar") ||
      s.entities.some((e) => e.team === 1 && e.queue.includes("mortar")),
  );
  assert.ok(s.nodes.find((n) => n.kind === "gas" && n.x > 16).amount < 1200);
});
test("workers deliver existing gas before gathering ore after a new order", () => {
  const s = createMatch("training"),
    w = s.entities.find((e) => e.team === 0 && e.kind === "worker");
  const gas = s.nodes.find((n) => n.kind === "gas" && n.x < 16),
    ore = s.nodes.find((n) => !n.kind && n.x < 10);
  command(s, { type: "order", ids: [w.id], target: gas.id });
  for (let i = 0; i < 300 && w.cargo < 2; i++) step(s);
  assert.equal(w.cargoKind, "gas");
  const carried = w.cargo;
  command(s, { type: "order", ids: [w.id], target: ore.id });
  for (let i = 0; i < 300 && s.gas[0] === 0; i++) step(s);
  assert.equal(s.gas[0], carried);
  assert.equal(s.ore[0], 320);
});

test("save rejects corrupt economy, duplicate or stale IDs, and impossible resource nodes", () => {
  for (const [mutate, error] of [
    [s => {s.gas = [0, -1];}, /Invalid economy/],
    [s => {s.economy = "unknown";}, /Invalid economy/],
    [s => {s.entities[1].id = s.entities[0].id;}, /Invalid identifiers/],
    [s => {s.nextId = s.entities.at(-1).id;}, /Invalid identifiers/],
    [s => {s.nodes[0].amount = -1;}, /Invalid ore/],
    [s => {s.nodes[0].kind = "unknown";}, /Invalid ore/],
  ]) {
    const state = createMatch();
    mutate(state);
    assert.throws(() => load(save(state)), error);
  }
});

test("invalid point and defeated scout never disclose unexplored terrain", () => {
  const state = createMatch();
  const scout = add(state, "dart", 0, 24, 15);
  scout.hp = 0;
  assert.equal(canSee(state, 0, {x: Infinity, y: 15}), false);
  assert.equal(command(state, {type: "stop", ids: [scout.id]}), true);
  assert.equal(fogAt(state, 0, {x: 24, y: 15}), "unexplored");
  const order = command(state, {type: "order", ids: [scout.id], kind: "constructor"});
  assert.equal(order, false);
  state.winner = 0;
  assert.equal(command(state, {type: "stop", ids: [scout.id]}), false);
});

test("an enclosed builder cannot spend on a visible but inaccessible site", () => {
  const state = createMatch();
  const worker = state.entities.find(e => e.kind === "worker" && e.team === 0);
  Object.assign(worker, {x: 8, y: 9});
  for (const [x,y] of [[7,9],[9,9],[8,8],[8,10]]) add(state, "pylon", 0, x, y);
  const ore = state.ore[0];
  assert.equal(command(state, {type: "build", ids: [worker.id], kind: "pylon", x: 12, y: 9}), false);
  assert.equal(state.ore[0], ore);
  assert.match(state.message, /cannot reach/);
});

test("a replacement worker resumes a stopped construction and gathers only while ore remains", () => {
  const state = createMatch("training");
  const [first, second] = state.entities.filter(e => e.kind === "worker" && e.team === 0);
  assert.equal(command(state, {type: "build", ids: [first.id], kind: "pylon", x: 8, y: 9}), true);
  const site = state.entities.at(-1);
  command(state, {type: "stop", ids: [first.id]});
  assert.equal(command(state, {type: "order", ids: [second.id], target: site.id}), true);
  assert.equal(second.order.mode, "build");
  assert.match(state.message, /Resuming construction/);
  run(state, 150);
  assert.equal(site.progress, 1);
  const node = state.nodes[0];
  assert.equal(command(state, {type: "order", ids: [first.id], target: node.id}), true);
  node.amount = 0;
  step(state);
  assert.equal(first.order, undefined);
  node.amount = 10;
  assert.equal(command(state, {type: "order", ids: [first.id], target: node.id}), true);
  state.nodes = state.nodes.filter(n => n.id !== node.id);
  step(state);
  assert.equal(first.order, undefined);
});

test("an attack refollows a visible moving target and clears a vanished one", () => {
  const state = createMatch("training");
  const dart = state.entities.find(e => e.kind === "dart" && e.team === 0);
  const foe = add(state, "worker", 1, dart.x + 5, dart.y);
  assert.equal(command(state, {type: "order", ids: [dart.id], target: foe.id}), true);
  assert.equal(dart.order.mode, "attack");
  dart.order.path = [];
  foe.y -= 1;
  step(state);
  assert.equal(dart.order.y, foe.y);
  assert.ok(dart.order.path.length);
  state.entities = state.entities.filter(e => e.id !== foe.id);
  step(state);
  assert.equal(dart.order, undefined);
});

test("late training AI sends its army homewards, and a missing opposing core ends the match", () => {
  const state = createMatch("training");
  state.tick = 2399;
  const dart = state.entities.find(e => e.kind === "dart" && e.team === 1);
  step(state);
  assert.equal(dart.order.mode, "attack");
  assert.equal(dart.order.x, 3);
  state.tick = 2419;
  state.entities = state.entities.filter(e => e.team !== 1 || e.kind !== "core");
  step(state);
  assert.equal(state.winner, 0);
});

test("coordinate-free commands cannot spend on an unseen corner or move a unit", () => {
  const state = createMatch();
  const worker = state.entities.find(e => e.kind === "worker" && e.team === 0);
  const ore = state.ore[0];
  const position = [worker.x, worker.y];
  assert.equal(command(state, {type: "build", ids: [worker.id], kind: "pylon"}), false);
  assert.equal(state.ore[0], ore);
  assert.equal(command(state, {type: "order", ids: [worker.id]}), true);
  step(state);
  assert.deepEqual([worker.x, worker.y], position);
});

test("ready production stays queued without a clear exit", () => {
  const state = createMatch("training");
  const factory = state.entities.find(e => e.kind === "foundry" && e.team === 0);
  for (const [dx,dy] of [[2,0],[-2,0],[0,-2]]) add(state, "pylon", 0, factory.x + dx, factory.y + dy);
  assert.equal(command(state, {type: "train", ids: [factory.id], kind: "dart"}), true);
  const paid = state.ore[0];
  run(state, 80);
  assert.deepEqual(factory.queue, ["dart"]);
  assert.equal(state.ore[0], paid);
  state.entities = state.entities.filter(e => e.kind !== "pylon" || e.x !== factory.x + 2);
  step(state);
  assert.equal(factory.queue.length, 0);
  assert.equal(state.entities.at(-1).kind, "dart");
  assert.equal(state.ore[0], paid);
});
