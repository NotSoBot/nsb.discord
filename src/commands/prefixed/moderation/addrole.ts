import { CommandClient } from 'detritus-client';

import { RoleMassCommand } from './role.mass.base';


export default class AddRoleCommand extends RoleMassCommand {
  constructor(client: CommandClient) {
    super(client, 'add');
  }
}
