import { CommandClient } from 'detritus-client';

import { RoleMassCommand } from './role.mass.base';


export default class RemoveRoleCommand extends RoleMassCommand {
  constructor(client: CommandClient) {
    super(client, 'remove');
  }
}
