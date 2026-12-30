const {test} = require("node:test");
const assert = require("node:assert/strict");
const {search} = require("../export-assets/search.js");

function record(title, path, body, category = "guide", method) {
  return {title, path, body, category, method, search: [title, path, body].map(s => s.toLowerCase())};
}

const index = [
  record("集群", "", "管理虚拟机快照，回滚。"),
  record("快照", "集群", "保留备份。"),
  record("回滚", "集群 › 快照", "选择目标。"),
  record("qm snapshot", "qm", "创建快照", "reference"),
  record("POST /nodes/{node}/qemu", "nodes", "创建虚拟机", "api", "POST"),
  record("请求参数", "nodes › POST /nodes/{node}/qemu", "VMID 必填", "api", "POST"),
  record("GET /nodes/{node}/qemu", "nodes", "列出虚拟机", "api", "GET"),
];
const titles = (query, category = "all", method = "") =>
  search(index, query, category, method).hits.map(hit => hit.item.title);

test("rank titles before text, avoid descendant floods and preserve ties", () => {
  assert.deepEqual(titles("快照"), ["快照", "集群", "qm snapshot"]);
  assert.deepEqual(titles(" 快照  回滚 快照 "), ["回滚", "集群"]);
  assert.deepEqual(titles("  "), []);
  assert.deepEqual(titles("快照", "reference"), ["qm snapshot"]);
});

test("combine HTTP method, parent path and literal parameter names", () => {
  assert.deepEqual(titles("", "api", "POST"), ["POST /nodes/{node}/qemu"]);
  assert.deepEqual(titles("{node} vmid", "api", "POST"), ["请求参数"]);
  assert.deepEqual(titles("vmid", "api", "GET"), []);
  assert.deepEqual(titles("GET /NODES"), ["GET /nodes/{node}/qemu"]);
  assert.deepEqual(titles("[.*"), []);
});

test("show bounded context for a hit deep in a long code block", () => {
  const body = "x".repeat(90000) + "find.me" + "y".repeat(500);
  const {hits} = search([record("Options", "", body)], "find.me", "all");
  assert.match(hits[0].excerpt, /^…x+find\.mey+…$/);
  assert.ok(hits[0].excerpt.length <= 142);
});
