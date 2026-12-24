import { Command, Interaction } from 'detritus-client';
import { Markup } from 'detritus-client/lib/utils';

import { ClusterCalls } from '../../../clustercalls';
import { DisplayPayload, displayReply, padCodeBlockFromRows, splitTextByAmount } from '../../../utils';


export const COMMAND_ID = 'bot.memory.usage';

export async function createMessage(
  context: Command.Context | Interaction.InteractionContext,
) {
  const title: Array<Array<string>> = [
    ['Shard:', String(context.client.shardId)],
  ];
  const rows: Array<Array<string>> = [
    ['C', 'RSS', 'HeapTotal', 'HeapUsed', 'External', 'Buffers'],
  ];

  const columns = ['rss', 'heapTotal', 'heapUsed', 'external', 'arrayBuffers'] as const;
  const total = columns.map(() => 0);
  const megabytes = (bytes: number) => String(Math.round(bytes / 1024 / 1024));
  if (context.manager) {
    title.unshift(['Cluster:', String(context.manager.clusterId)]);
  }
  const entries = context.manager
    ? await context.manager.broadcastCall<NodeJS.MemoryUsage>(ClusterCalls.MEMORY)
    : [{clusterId: 0, ok: true as const, result: process.memoryUsage()}];
  for (const entry of entries) {
    const values = columns.map((key, index) => {
      if (!entry.ok) {
        return '?';
      }
      total[index] += entry.result[key];
      return megabytes(entry.result[key]);
    });
    rows.push([String(entry.clusterId), ...values]);
  }
  rows.push(['T', ...total.map(megabytes)]);

  const paddedRows = padCodeBlockFromRows(rows, {join: '| '});
  const largestRow = paddedRows.reduce((x: number, row: string) => Math.max(x, row.length), 0);
  paddedRows.splice(1, 0, '-'.repeat(largestRow));

  const content = [
    padCodeBlockFromRows(title).join('\n') + '\n',
    paddedRows.join('\n'),
  ].join('\n');

  if (5900 < content.length) {
    return await displayReply(context, {files: [{filename: `usage.json`, value: content}]});
  }

  const payload: DisplayPayload = {fields: []};
  {
    const parts = splitTextByAmount(content, 1988, '\n');
    payload.description = Markup.codeblock(parts.shift()!, {language: 'py'});
    {
      const fieldParts = splitTextByAmount(parts.join('\n'), 1012, '\n');
      for (let part of fieldParts) {
        payload.fields!.push({name: '\u200b', value: Markup.codeblock(part, {language: '\py'})});
      }
    }
  }
  return displayReply(context, payload);
}
