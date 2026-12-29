const test = require('node:test');
const assert = require('node:assert/strict');
const { rotate, neighbor, inspect, generate } = require('../netwalk.js');

function seeded(seed) {
  return () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
}

test('all pipe shapes rotate clockwise, reverse correctly and preserve ports', () => {
  assert.equal(rotate(1), 2);
  assert.equal(rotate(2), 4);
  assert.equal(rotate(4), 8);
  assert.equal(rotate(8), 1);
  for (let mask = 1; mask < 16; mask++) {
    assert.equal(rotate(mask, 4), mask);
    assert.equal(rotate(rotate(mask), -1), mask);
    assert.equal(rotate(mask, 17), rotate(mask));
    assert.equal(rotate(mask).toString(2).replaceAll('0', '').length, mask.toString(2).replaceAll('0', '').length);
  }
});

test('edges never wrap to a different row or the opposite side', () => {
  assert.equal(neighbor(0, 0, 5), -1);
  assert.equal(neighbor(0, 3, 5), -1);
  assert.equal(neighbor(4, 1, 5), -1);
  assert.equal(neighbor(24, 2, 5), -1);
  assert.equal(neighbor(12, 1, 5), 13);
});

test('power requires reciprocal ports; an all-connected network with open ends cannot win', () => {
  const solved = [6, 8, 3, 8];
  assert.equal(inspect(solved, 2, 0).won, true);
  const open = [7, 8, 3, 8];
  assert.equal(inspect(open, 2, 0).connected.size, 4);
  assert.equal(inspect(open, 2, 0).loose, 1);
  assert.equal(inspect(open, 2, 0).won, false);
  assert.equal(inspect([2, 1, 0, 0], 2, 0).connected.size, 1);
});

for (const size of [5, 7, 9]) {
  test(size + '×' + size + ': 200 reproducible boards have a valid solution and an unsolved scramble', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const puzzle = generate(size, seeded(seed));
      const solved = inspect(puzzle.solution, size, puzzle.source);
      assert.equal(solved.won, true);
      assert.equal(solved.loose, 0);
      assert.equal(solved.connected.size, size * size);
      assert.equal(inspect(puzzle.masks, size, puzzle.source).won, false);
      assert.ok(puzzle.solution.every(mask => mask > 0 && mask < 16));
      const ports = puzzle.solution.reduce((sum, mask) => sum + mask.toString(2).replaceAll('0', '').length, 0);
      assert.equal(ports, 2 * (size * size - 1));
      assert.ok(puzzle.devices.length >= 2);
      for (const index of puzzle.devices) {
        assert.notEqual(index, puzzle.source);
        assert.equal(puzzle.solution[index] & (puzzle.solution[index] - 1), 0);
      }
      puzzle.masks.forEach((mask, i) => assert.equal(mask, rotate(puzzle.solution[i], puzzle.turns[i])));
    }
  });
}

test('even a constant random source produces an unsolved, solvable puzzle', () => {
  for (const random of [() => 0, () => .999999]) {
    const puzzle = generate(5, random);
    assert.equal(inspect(puzzle.solution, 5, puzzle.source).won, true);
    assert.equal(inspect(puzzle.masks, 5, puzzle.source).won, false);
  }
});
