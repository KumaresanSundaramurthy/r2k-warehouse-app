/* Hands the tapped list row to its edit page, for records that have no get-by-id API. */
let held: Record<string, any> | null = null;

export const holdEditRow = (row: Record<string, any>) => { held = row; };

export const heldEditRow = (key: string, uid: number) => (held && Number(held[key]) === uid ? held : null);
