// Parse "Audi TT (3rd Generation (8S)) (2022)" into title + subtitle joined by " • ".
// Walks balanced parens so nested groups like "(8S)" inside "(3rd Generation (8S))"
// are preserved as inner content, while the outer brackets that act as subtitle
// separators are stripped and replaced with bullets.
export const formatCardName = (name: string): { title: string; subtitle: string } => {
  const firstParen = name.indexOf('(');
  if (firstParen <= 0) return { title: name.trim(), subtitle: '' };
  const title = name.slice(0, firstParen).trim();
  const rest = name.slice(firstParen);

  const parts: string[] = [];
  let i = 0;
  while (i < rest.length) {
    if (rest[i] === '(') {
      let depth = 1;
      let j = i + 1;
      while (j < rest.length && depth > 0) {
        if (rest[j] === '(') depth++;
        else if (rest[j] === ')') depth--;
        if (depth > 0) j++;
      }
      const inner = rest.slice(i + 1, j).trim();
      if (inner) parts.push(inner);
      i = j + 1;
    } else if (/\s/.test(rest[i])) {
      i++;
    } else {
      let j = i;
      while (j < rest.length && rest[j] !== '(') j++;
      const text = rest.slice(i, j).trim();
      if (text) parts.push(text);
      i = j;
    }
  }
  return { title, subtitle: parts.join(' • ') };
};
