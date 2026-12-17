import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ROUTING_SERVER, serviceUrl } from './routingServer.ts';

describe('routing server', () => {
  it('uses the FOSSGIS community server by default, a second between requests', () => {
    assert.equal(serviceUrl('route', 'drive'), 'https://routing.openstreetmap.de/routed-car/route/v1/driving/');
    assert.equal(serviceUrl('match', 'walk'), 'https://routing.openstreetmap.de/routed-foot/match/v1/driving/');
    assert.equal(ROUTING_SERVER.gapMs, 1100);
  });

  it('can point at your own server, one per profile', () => {
    assert.equal(serviceUrl('route', 'ride', 'https://osrm.example.com/{profile}/'), 'https://osrm.example.com/bike/route/v1/driving/');
    assert.equal(serviceUrl('match', 'drive', 'https://car.example.com'), 'https://car.example.com/match/v1/driving/', 'a single-profile server');
  });
});
