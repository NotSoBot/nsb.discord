const {ClusterClient} = require('detritus-client');
const {registerClusterCalls} = require('../../lib/clustercalls');
const {setClusterStartup} = require('../../lib/utils/clusterstartup');

const cluster = new ClusterClient({gateway: {compress: false, intents: 1}});
cluster.fillApplications = cluster.fillOauth2Application = cluster.fillApplicationEmojis = async () => {};
setClusterStartup({attempt: 1, error: null, phase: 'starting', retryAt: null, stage: 'commands'});
registerClusterCalls(cluster);

// Start both broadcasts from a real child. Only the final Discord reply is stubbed.
cluster.calls.set('test.reports', async (worker) => {
  const tools = require('../../lib/utils/tools');
  tools.displayReply = (_, payload) => payload.description;
  const shards = require('../../lib/utils/formatter/commands/utils.shards');
  const memory = require('../../lib/utils/formatter/commands/utils.memory.usage');
  const ctx = {client: worker.shards.first(), manager: worker.manager};
  return {
    evalEnabled: worker.allowEval,
    shards: await shards.createMessage(ctx),
    memory: await memory.createMessage(ctx),
  };
});
cluster.run().catch(error => {
  console.error(error);
  process.exit(1);
});
