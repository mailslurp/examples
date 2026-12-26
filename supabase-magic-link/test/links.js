import { parseFragment } from 'parse5';

export function messageLinks(html) {
  const links = [];
  function walk(node) {
    if (node.tagName === 'a') {
      const href = node.attrs.find(attr => attr.name === 'href')?.value;
      if (href) links.push(href);
    }
    node.childNodes?.forEach(walk);
  }
  walk(parseFragment(html));
  return links;
}

export function verificationLink(links, project, callback, actions = ['signup', 'magiclink']) {
  const endpoint = new URL('/auth/v1/verify', project);
  const matches = new Set();
  for (const href of links) {
    let url;
    try { url = new URL(href); } catch { continue; }
    const params = url.searchParams;
    if (url.origin === endpoint.origin && url.pathname === endpoint.pathname &&
        !url.username && !url.password && !url.hash &&
        ['token', 'type', 'redirect_to'].every(key => params.getAll(key).length === 1) &&
        params.get('token') && actions.includes(params.get('type')) &&
        params.get('redirect_to') === callback) matches.add(url.href);
  }
  if (matches.size !== 1) throw new Error('Expected one Supabase verification link for this project and callback.');
  return [...matches][0];
}
