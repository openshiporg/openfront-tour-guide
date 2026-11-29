import { list } from '@keystone-6/core'
import { allOperations } from '@keystone-6/core/access'
import { checkbox, relationship, text } from '@keystone-6/core/fields'

import { isSignedIn, permissions, permissionNames } from '../access'
import { trackingFields } from './trackingFields'

export const Role = list({
  access: {
    operation: {
      ...allOperations(permissions.canManageRoles),
      query: isSignedIn,
    },
  },
  ui: {
    // Roles are an owner's tool: staff who cannot manage roles do not get the list in their menu or on their home page.
    isHidden: args => !permissions.canManageRoles(args),
    hideCreate: args => !permissions.canManageRoles(args),
    hideDelete: args => !permissions.canManageRoles(args),
    listView: {
      initialColumns: ['name', 'assignedTo'],
    },
    itemView: {
      defaultFieldMode: args => (permissions.canManageRoles(args) ? 'edit' : 'read'),
    },
  },
  fields: {
    name: text({ validation: { isRequired: true } }),
    ...Object.fromEntries(permissionNames.map(key => [key, checkbox({ defaultValue: false })])),
    ...trackingFields,
    assignedTo: relationship({
      ref: 'User.role',
      many: true,
      isFilterable: permissions.canSeeOtherPeople,
      ui: {
        itemView: { fieldMode: 'read' },
      },
    }),
  },
});