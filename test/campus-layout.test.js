const test = require('node:test');
const assert = require('node:assert/strict');
const campus = require('../public/campus-layout.json');

test('campus map dimensions agree with the published school area and units', () => {
  assert.equal(campus.units, 'meters');
  const areaMu = campus.campus.width * campus.campus.depth / 666.6667;
  assert.ok(Math.abs(areaMu - campus.campus.areaMuReported) < 5);
});

test('first-time multiplayer spawn faces north from the real school entrance', () => {
  assert.equal(campus.spawn.x, 0);
  assert.equal(campus.spawn.z, 190);
  assert.equal(campus.spawn.yaw, 0);
  assert.ok(campus.spawn.z < campus.features.find((feature) => feature.id === 'main-gate').z + 45);
  assert.ok(campus.spawn.z < campus.bounds.maxZ);
});

test('the school track stays west of the teaching buildings', () => {
  const track = campus.features.find((feature) => feature.id === 'track');
  const main = campus.features.find((feature) => feature.id === 'curved-main-teaching-building');
  assert.ok(track.x < 0);
  assert.ok(track.x + track.width / 2 < main.x - main.width / 4);
});
