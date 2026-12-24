import { Command, Interaction } from 'detritus-client';
import { Markup } from 'detritus-client/lib/utils';

import { ClusterCalls, ClusterInformation } from '../../../clustercalls';
import { DisplayPayload, displayReply, padCodeBlockFromRows, splitTextByAmount } from '../../../utils';


export async function getClusterInformation(context: Command.Context | Interaction.InteractionContext) {
  if (!context.manager) {
    return [];
  }
  return context.manager.broadcastCall<ClusterInformation>(ClusterCalls.INFORMATION);
}


export const COMMAND_ID = 'bot.shards';

export async function createMessage(
  context: Command.Context | Interaction.InteractionContext,
) {
  const title: Array<Array<string>> = [
    ['Shard:', String(context.client.shardId)],
  ];
  const rows: Array<Array<string>> = [
    ['C', 'G', 'M', 'RAM'],
  ];

  if (context.manager) {
    title.unshift(['Cluster:', String(context.manager.clusterId)]);

    const allResults = await getClusterInformation(context);
    const results: Array<ClusterInformation> = [];
    for (const entry of allResults) {
      const clusterId = String(entry.clusterId);
      if (!entry.ok) {
        rows.push([clusterId, '?', '?', '?']);
        continue;
      }
      const information = entry.result;
      results.push(information);
      rows.push([
        clusterId,
        String(information.objects.guilds),
        String(information.objects.members),
        `${Math.round(information.ramUsage / 1024 / 1024)}`,
      ]);
    }

    const totalUsage = results.reduce((x, info) => x + info.ramUsage, 0);
    rows.push([
      'T',
      String(results.reduce((x, info) => x + info.objects.guilds, 0)),
      String(results.reduce((x, info) => x + info.objects.members, 0)),
      `${Math.round(totalUsage / 1024 / 1024)}`,
    ]);
  }

  const paddedRows = padCodeBlockFromRows(rows, {join: '| '});
  const largestRow = paddedRows.reduce((x: number, row: string) => Math.max(x, row.length), 0);
  paddedRows.splice(1, 0, '-'.repeat(largestRow));

  const content = [
    padCodeBlockFromRows(title).join('\n') + '\n',
    paddedRows.join('\n'),
  ].join('\n');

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
