export function applyPersonFilter(items, genre = null) {
  return items
    .filter(item => item.type !== "person")
    .filter(item => genre == null || item.genresIds?.includes(genre));
}
