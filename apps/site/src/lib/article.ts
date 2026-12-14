/** "a" or "az", by the first sound of the next word or number: "az 5", "a 43", "az 1360", "az Óra". */
export const articleOf = (next: string | number): "a" | "az" =>
  /^([aáeéiíoóöőuúüű5]|1(\d{3})?$)/i.test(String(next)) ? "az" : "a";
