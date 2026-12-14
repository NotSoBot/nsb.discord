import assert from 'node:assert/strict';
import test from 'node:test';
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
const {parse, PrivateVariables, TagFunctions} = require('../lib/utils/tags');

async function run(source, args = '', context = {}, limits = {}) {
  const variables = {[PrivateVariables.DEADLINE]: Date.now() + 5000};
  return (await parse({userId: '1', maxAttachmentSize: 1e6}, source, args, variables, context, limits)).text;
}

test('shared parser preserves quoting, escapes, lazy branches and local variable scope', async () => {
  const code = '{set:x|{upper:{arg}}}{if:{argslen}|=|2|then:{get:x} {arg:-1}|else:{error:wrong branch}}';
  assert.equal(await run(code, '"Hello world" 🌏'), 'HELLO WORLD 🌏');
  assert.equal(await run('\\{platform\\} \\| {reverse:שלום🌏}{newline}{args:1|3}', '0 a b c'), '{platform} | 🌏םולש\na b');
  assert.equal(await run('{if:9007199254740993|>|9007199254740992|then:yes|else:no|finally:!}'), 'yes!');
  assert.equal(await run('{iferror:{error:missing}|{get:error}}:{get:error|gone}'), 'missing:gone');
  assert.equal(await run('before{iferror:{exit:stop}|ignored}after'), 'stop');
  assert.equal(await run('{if:abc|?|^A|then:ok}'), 'ok');
  assert.equal(await run('{unknown:{upper:nested}}{ignore:{arg}}{note:{error:oops}}'), '{unknown:NESTED}{arg}');
});

test('Discord restrictions and limits still apply to nested shared functions', async () => {
  await assert.rejects(run('{lower:{upper:unsafe}}', '', {blockedFunctions: new Set([TagFunctions.STRING_UPPER])}), /upper/i);
  await assert.rejects(run('{if:1|=|1|then:{js:42}}', '', {blocksCode: true}), /js/i);
  await assert.rejects(run('{upper:abcd}', '', {}, {MAX_TEXT_LENGTH: 3}), /3/);
  await assert.rejects(run('{upper:{lower:x}}', '', {}, {MAX_FUNCTION_CALLS: 1}), /1/);
});
