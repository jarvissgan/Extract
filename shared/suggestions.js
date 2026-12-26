// The most-used transaction names, each with its most recent amount, category and note, for
// autocomplete and quick add. Names that differ only in case count as one.
// Transactions are { type, name, amount, category, note, createdAt (ISO) }, in any order.
export const buildSuggestions = (transactions, limit = 100) => {
  const byName = new Map();
  for (const t of transactions) {
    const key = `${t.type}|${t.name.trim().toLowerCase()}`;
    const known = byName.get(key);
    if (!known) byName.set(key, { latest: t, uses: 1 });
    else {
      known.uses += 1;
      if (t.createdAt > known.latest.createdAt) known.latest = t;
    }
  }
  return [...byName.values()]
    .sort((a, b) => b.uses - a.uses || (a.latest.createdAt < b.latest.createdAt ? 1 : -1))
    .slice(0, limit)
    .map(({ latest, uses }) => ({
      name: latest.name,
      type: latest.type,
      amount: latest.amount,
      category: latest.category,
      note: latest.note,
      uses,
    }));
};
