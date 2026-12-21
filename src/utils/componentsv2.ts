import { MessageComponentTypes } from 'detritus-client/lib/constants';
import { Components, ComponentContainer } from 'detritus-client/lib/utils';

// The published Detritus rc.1 predates these builders. Detect them at runtime so a rolling
// upgrade keeps every field and tag action visible on older workers.
export const COLLAPSIBLE = 24;
export const ThumbnailSize = {LARGE_RESPONSIVE: 0, MEDIUM_RESPONSIVE: 2, SMALL: 4} as const;

type Component = Record<string, any>;

export function addCollapsible(parent: Components | ComponentContainer, data: Component): void {
  if ('createCollapsible' in parent && typeof parent.createCollapsible === 'function') {
    parent.createCollapsible(data);
    return;
  }
  for (const item of data.items) {
    parent.addTextDisplay({content: ['**' + item.label + '**', item.description].filter(Boolean).join('\n')});
    for (const child of item.components) addLayoutComponent(parent, child);
  }
}

// Used by both TagScript messages and paginated layouts. Detritus builds every nested
// child, including its run handler, when constructing a container or collapsible.
export function addLayoutComponent(root: Components | ComponentContainer, component: Component): void {
  if (typeof component.toJSON === 'function') {
    (root.components as Component[]).push(component);
    return;
  }
  const start = root.components.length;
  switch (component.type) {
    case COLLAPSIBLE: addCollapsible(root, component); break;
    case MessageComponentTypes.ACTION_ROW: root.createActionRow(component); break;
    case MessageComponentTypes.CONTAINER: {
      if (!(root instanceof Components)) throw new Error('Unexpected nested container');
      const container = root.createContainer({...component, components: []});
      for (const child of component.components) addLayoutComponent(container, child);
    }; break;
    case MessageComponentTypes.FILE: root.createFile(component); break;
    case MessageComponentTypes.MEDIA_GALLERY: root.createMediaGallery(component); break;
    case MessageComponentTypes.SECTION: root.createSection(component); break;
    case MessageComponentTypes.SEPARATOR: root.createSeparator(component); break;
    case MessageComponentTypes.TEXT_DISPLAY: root.createTextDisplay(component); break;
    default: throw new Error('Unsupported layout component type ' + component.type);
  }
  // Detritus initializes link items with a null custom_id. Omit that key entirely
  // on the wire, just as for the link menus on command replies.
  if (root instanceof Components) {
    for (const child of walkComponents(root.components.slice(start))) {
      if (child.type === MessageComponentTypes.MENU_ACTION_ITEM && child.url) child.customId = undefined;
    }
  }
}

// Only descend through component-bearing slots. Gallery items, select options and menu
// groups aren't components and don't count against Discord's 40-component budget.
export function componentChildren(node: Component): Component[] {
  if (node.type === COLLAPSIBLE || node.type === MessageComponentTypes.OVERFLOW_MENU) {
    const groups = node.type === COLLAPSIBLE ? node.items : node.groups;
    return (groups || []).flatMap((group: Component) => group.components || []);
  }
  const children = node.components || [];
  return node.accessory ? [...children, node.accessory] : children;
}

export function* walkComponents(nodes: Component[]): Generator<Component> {
  for (const node of nodes) {
    yield node;
    yield* walkComponents(componentChildren(node));
  }
}

export function fitsComponentLimits(nodes: Component[], reserved = 0, textLength = 0): boolean {
  for (const node of walkComponents(nodes)) {
    if (++reserved > 40) return false;
    if (node.type === MessageComponentTypes.TEXT_DISPLAY) textLength += node.content.length;
  }
  return textLength <= 4000;
}
