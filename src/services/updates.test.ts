import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mainScriptName } from './updates.ts';

describe('new version check', () => {
  it('reads the main script name from a published index.html', () => {
    const html = '<head><script type="module" crossorigin src="./assets/index-Bq3x9kLm.js"></script><link rel="stylesheet" href="./assets/index-1.css"></head>';
    assert.equal(mainScriptName(html), 'index-Bq3x9kLm.js');
    assert.equal(mainScriptName('<script src="./assets/index-zz99aa11.js" type="module"></script>'), 'index-zz99aa11.js');
    assert.equal(mainScriptName('<p>no script</p>'), undefined);
  });
});
