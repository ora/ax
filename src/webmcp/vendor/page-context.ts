// Adapted from ora's WebMCP audit engine (src/lib/webmcp-audit/page-context.ts).
// A change to what is read belongs in the engine first, then here.
//
// Deviation: ora parses the page's HTML with htmlparser2, which would be a
// runtime dependency here, so this walks the live DOM that HTML is serialized
// from. The skipped elements, the spacing and the limits are the engine's. Known
// differences: ora stops at 2 MB of HTML, and reads tags inside an iframe's
// fallback and a description inside noscript.
//
// Every property is read through the prototype, because a form field named
// "nextSibling" replaces that property on its form.
export const PAGE_CONTEXT_EXPRESSION = `(function () {
  var MAX = 8000, MAX_DESCRIPTION = 500, MAX_DEPTH = 1000;
  var SKIPPED = { script: 1, style: 1, noscript: 1, svg: 1, template: 1 };
  function reader(proto, name) {
    var get = Object.getOwnPropertyDescriptor(proto, name).get;
    return function (node) { return get.call(node); };
  }
  var typeOf = reader(Node.prototype, "nodeType"), childOf = reader(Node.prototype, "firstChild");
  var nextOf = reader(Node.prototype, "nextSibling"), parentOf = reader(Node.prototype, "parentElement");
  var nameOf = reader(Element.prototype, "localName"), hasAttribute = Element.prototype.hasAttribute;
  var description = "", text = "", depth = 0, node = document.documentElement;
  function append(part) {
    if (text.length >= MAX) return;
    var flat = part.replace(/\\s+/g, " ");
    text += text.endsWith(" ") ? flat.trimStart() : flat;
  }
  while (node && text.length < MAX && depth < MAX_DEPTH) {
    var child = null, type = typeOf(node);
    if (type === 3) append(node.data);
    if (type === 1) {
      var name = nameOf(node);
      if (name === "meta" && (node.getAttribute("name") || "").toLowerCase() === "description") description = description || node.getAttribute("content") || "";
      append(" ");
      if (!SKIPPED[name] && !hasAttribute.call(node, "hidden")) child = childOf(node);
    }
    if (child) { node = child; depth += 1; continue; }
    while (node && !nextOf(node)) { node = parentOf(node); depth -= 1; append(" "); }
    node = node && nextOf(node);
  }
  return (description.slice(0, MAX_DESCRIPTION) + " " + text).replace(/\\s+/g, " ").trim().slice(0, MAX) || null;
})()`;
