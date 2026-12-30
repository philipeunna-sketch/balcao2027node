import {defaultTreeAdapter, parseFragment} from "parse5";

const elements = new Set(["meta", "link", "script", "style"]);

export function validateHeadTags(value: unknown): string {
  if (typeof value !== "string") throw new Error("Informe as tags em formato HTML.");
  if (value.length > 65536) throw new Error("O campo comporta até 65.536 caracteres.");
  const markup = value.trim();
  const fragment = parseFragment(markup, {
    sourceCodeLocationInfo: true,
    onParseError(error) { throw new Error(`Confira a sintaxe do HTML na linha ${error.startLine}.`); },
  });
  let end = 0;
  for (const node of fragment.childNodes) {
    const location = node.sourceCodeLocation;
    if (!location || location.startOffset !== end) throw new Error("Cole somente o conteúdo interno do cabeçalho.");
    end = location.endOffset;
    if (defaultTreeAdapter.isCommentNode(node)) continue;
    if (defaultTreeAdapter.isTextNode(node) && !markup.slice(location.startOffset, end).trim()) continue;
    if (!defaultTreeAdapter.isElementNode(node) || !elements.has(node.tagName)) {
      throw new Error("Use tags meta, link, script ou style dentro do cabeçalho.");
    }
    if ((node.tagName === "script" || node.tagName === "style") && !node.sourceCodeLocation?.endTag) {
      throw new Error(`Falta o fechamento de <${node.tagName}>.`);
    }
  }
  if (end !== markup.length) throw new Error("Remova o HTML que está fora das tags de cabeçalho.");
  return markup;
}
