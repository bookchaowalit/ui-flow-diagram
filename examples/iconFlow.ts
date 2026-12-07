import { Bot, MessageCircle, Receipt, ShoppingCart, Users, Zap } from "@lucide/icons";
import { siLine } from "simple-icons";
import type { FlowSpec } from "@bookchaowalit/ui-flow-diagram";

// A chat flow with icons: Lucide icons passed as they are, and a brand logo from Simple Icons.
// Each step says what travels along its lines, and two lines carry a word.
// The chatbot is a decision, the order is stored data, and a group marks what runs by itself.
export const chatFlow: FlowSpec = {
  nodes: [
    { id: "customer", name: "Customer", col: 0, row: 1, icon: Users },
    { id: "line", name: "LINE OA", col: 1, row: 1, icon: siLine.path, iconColor: `#${siLine.hex}`, note: "24/7" },
    { id: "bot", name: "Chatbot", col: 2, row: 1, icon: Bot, shape: "decision" },
    { id: "answer", name: "Instant answer", col: 3, row: 0, icon: Zap },
    { id: "order", name: "Order", col: 3, row: 2, icon: ShoppingCart, shape: "database" },
  ],
  steps: [
    { edges: [["customer", "line"]], text: "A customer sends a message on LINE OA", carry: { icon: MessageCircle } },
    { edges: [["line", "bot"]], text: "The chatbot receives it", carry: { icon: MessageCircle } },
    {
      edges: [["bot", "answer"], ["bot", "order"]],
      text: "It answers right away, or takes the order",
      carry: { icon: Receipt },
    },
  ],
  edgeLabels: [
    { from: "bot", to: "answer", text: "reply" },
    { from: "bot", to: "order", text: "order" },
  ],
  groups: [{ label: "Automated", nodes: ["bot", "answer", "order"] }],
};
