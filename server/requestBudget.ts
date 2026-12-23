// Per warm instance only. Retain bounded, short-lived counters without logging identifiers.
export function createBudget(capacity = 4096) {
  const buckets = new Map<string, {until:number; count:number}>();
  return (key:string, limit:number, now = Date.now()) => {
    let bucket = buckets.get(key);
    if (!bucket || now >= bucket.until) {
      buckets.delete(key);
      if (buckets.size >= capacity) buckets.delete(buckets.keys().next().value!);
      bucket = {until:now + 60000, count:0};
      buckets.set(key, bucket);
    }
    return ++bucket.count <= limit;
  };
}
