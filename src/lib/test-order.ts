export function getTestQuestionOrder(
  sessionId: string,
  questionIds: string[],
): string[] {
  const orderedIds = [...questionIds];
  let seed = 2166136261;

  for (const character of sessionId) {
    seed = Math.imul(seed ^ character.charCodeAt(0), 16777619);
  }

  for (let index = orderedIds.length - 1; index > 0; index -= 1) {
    seed += 0x6d2b79f5;
    let value = seed;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    const random = ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    const swapIndex = Math.floor(random * (index + 1));
    [orderedIds[index], orderedIds[swapIndex]] = [
      orderedIds[swapIndex],
      orderedIds[index],
    ];
  }

  return orderedIds;
}
