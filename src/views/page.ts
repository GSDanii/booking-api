interface Page<Item> {
  items: Item[];
  page: number;
  pageSize: number;
  total: number;
}

export function pageView<Item, View>(
  { items, page, pageSize, total }: Page<Item>,
  view: (item: Item) => View,
) {
  return { items: items.map(view), page, pageSize, total };
}
