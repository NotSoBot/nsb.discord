import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Readable } from 'node:stream';
import test from 'node:test';

const require = createRequire(import.meta.url);
const {prepareFiles} = require('../lib/utils/tools.js');
const {UserError} = require('../lib/utils/errors.js');
const {CamelCaseToSnakeCase} = require('detritus-client-rest/lib/utils');
const MiB = 1024 * 1024;

function destination(limit, modifySlots = () => {}) {
  const requests = [], uploads = [];
  const context = {
    userId: 'user', channelId: 'destination', inDm: true, interaction: {isBotPresent: true}, maxAttachmentSize: limit,
    rest: {async createChannelAttachments(id, {files}) {
      requests.push({id, files});
      const attachments = new Map(files.toReversed().map(({id, filename}) => [filename, {
        id: String(id), uploadFilename: 'uploaded/' + filename,
        async upload(value) { uploads.push({id, value}); },
      }]));
      modifySlots(attachments);
      return {attachments};
    }},
  };
  return {context, requests, uploads};
}

test('small uploads stay inline; oversized UTF-8 text, blobs, and streams fail before any upload', async () => {
  const {context, requests} = destination(10);
  const options = {file: {filename: 'note', value: 'éé'}};
  await prepareFiles(context, options);
  assert.equal(options.files[0].value, 'éé');
  assert.equal(options.file, undefined);
  for (const value of ['é'.repeat(6), new Blob(['x'.repeat(11)]), Readable.from(['123456', '78901'])]) {
    await assert.rejects(prepareFiles(context, {file: {value}}), UserError);
  }
  assert.deepEqual(requests, []);
});

test('each attachment through 25 MiB stays inline regardless of total size or proximity to the destination limit', async () => {
  for (const [limit, size] of [[10, 10], [10 * MiB, 6 * MiB], [100 * MiB, 15 * MiB], [25 * MiB, 25 * MiB]]) {
    const {context, requests} = destination(limit);
    const buffer = Buffer.alloc(size);
    const options = {files: [{filename: 'a', value: buffer}, {filename: 'b', value: buffer}]};
    await prepareFiles(context, options);
    assert.equal(requests.length, 0);
    assert.equal(options.files.length, 2);
    assert.equal(options.attachments, undefined);
  }
});

test('large attachments request one-byte slots together and upload the full buffers', async () => {
  const limit = 100 * MiB;
  const buffer = Buffer.alloc(25 * MiB + 1);
  const {context, requests, uploads} = destination(limit);
  const options = {
    attachments: [{id: '123456789', filename: 'keep.jpg'}, {id: 7, description: 'explicit alt'}],
    files: [{key: 'files[7]', filename: 'one.bin', value: buffer, hasSpoiler: true}, {filename: 'two.bin', value: buffer}],
  };
  await prepareFiles(context, options);
  assert.deepEqual(requests, [{id: 'destination', files: [
    {id: 7, filename: 'SPOILER_one.bin', fileSize: 1}, {id: 1, filename: 'two.bin', fileSize: 1},
  ]}]);
  assert.deepEqual(uploads.map(x => x.id), [7, 1]);
  for (const upload of uploads) assert.equal(upload.value, buffer);
  assert.deepEqual(options.attachments.map(x => [x.id, x.uploadedFilename]), [
    ['123456789', undefined], [7, 'uploaded/SPOILER_one.bin'], [1, 'uploaded/two.bin'],
  ]);
  assert.equal(options.attachments[1].description, 'explicit alt');
  const [body, multipart] = CamelCaseToSnakeCase.MessageEdit(options);
  assert.deepEqual(multipart, []);
  assert.equal(body.attachments[1].uploaded_filename, 'uploaded/SPOILER_one.bin');
  await prepareFiles(context, options);
  assert.equal(requests.length, 1);
});

test('mixed replies preserve the original order, multipart IDs, spoilers and metadata across send and edit', async () => {
  const {context, requests, uploads} = destination(100 * MiB);
  const big = Buffer.alloc(26 * MiB);
  const options = {files: [
    {filename: 'first.png', value: 'a', hasSpoiler: true},
    {filename: 'big.mp4', value: big},
    {filename: 'last.jpg', value: 'b', description: 'last alt'},
    {filename: 'other.mp4', value: big, key: 'files[8]'},
  ]};
  await prepareFiles(context, options);
  assert.equal(requests.length, 1);
  assert.deepEqual(requests[0].files.map(file => file.id), [1, 8]);
  assert.deepEqual(uploads.map(file => file.id), [1, 8]);
  for (const encode of [CamelCaseToSnakeCase.MessageCreate, CamelCaseToSnakeCase.MessageEdit, CamelCaseToSnakeCase.InteractionResponseInnerPayload]) {
    const [body, multipart] = encode(options);
    assert.deepEqual(body.attachments.map(f => [f.id, f.filename, f.uploaded_filename]), [
      [0, 'SPOILER_first.png', undefined], [1, 'big.mp4', 'uploaded/big.mp4'],
      [2, 'last.jpg', undefined], [8, 'other.mp4', 'uploaded/other.mp4'],
    ]);
    assert.equal(body.attachments[2].description, 'last alt');
    assert.deepEqual(multipart.map(f => [f.key, f.value]), [['files[0]', 'a'], ['files[2]', 'b']]);
  }
  await prepareFiles(context, options);
  assert.equal(requests.length, 1);
});

test('missing upload slots and a failed PUT leave a retryable message with all of its files', async () => {
  const big = Buffer.alloc(25 * MiB + 1);
  for (const modify of [
    slots => slots.delete('b'),
    slots => {slots.get('b').upload = async () => {throw new Error('PUT failed');};},
  ]) {
    const options = {attachments: [{id: 'old'}], files: [
      {filename: 'a', value: 'ééé'}, {filename: 'b', value: big},
    ]};
    const {context} = destination(100 * MiB, modify);
    await assert.rejects(prepareFiles(context, options));
    assert.equal(options.files.length, 2);
    assert.deepEqual(options.attachments, [{id: 'old'}]);
    const retry = destination(100 * MiB);
    await prepareFiles(retry.context, options);
    assert.deepEqual(retry.requests[0].files.map(f => f.fileSize), [1]);
  }
});
