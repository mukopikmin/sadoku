import type { Parent, PhrasingContent, Root } from "mdast";
import type { Plugin } from "unified";

const markImage = (children: PhrasingContent[]): boolean => {
  const content = children.filter(
    (child) => child.type !== "text" || child.value.trim() !== "",
  );
  if (content.length !== 1) return false;

  const [node] = content;
  switch (node.type) {
    case "link":
    case "linkReference":
      if (!markImage(node.children)) return false;
      break;
    case "image":
    case "imageReference":
      break;
    case "delete":
    case "emphasis":
    case "strong":
      return markImage(node.children);
    default:
      return false;
  }
  node.data = {
    ...node.data,
    hProperties: {
      ...node.data?.hProperties,
      "data-standalone-image": true,
    },
  };
  return true;
};

// Use source paragraphs before the review UI splits quotes into line targets.
export const remarkStandaloneImages: Plugin<[], Root> = () => (tree) => {
  const visit = (parent: Parent) => {
    for (const node of parent.children) {
      if (node.type === "paragraph") markImage(node.children);
      else if ("children" in node) visit(node);
    }
  };
  visit(tree);
};
