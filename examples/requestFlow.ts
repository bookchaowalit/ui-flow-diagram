import type { FlowSpec } from "@bookchaowalit/ui-flow-diagram";

// A web request from the browser to the database and back.
export const requestFlow: FlowSpec = {
  nodes: [
    { id: "user", name: "Browser", col: 0, row: 1 },
    { id: "lb", name: "Load balancer", col: 1, row: 1 },
    { id: "api1", name: "API 1", col: 2, row: 0 },
    { id: "api2", name: "API 2", col: 2, row: 2 },
    { id: "cache", name: "Cache", col: 3, row: 0 },
    { id: "db", name: "Database", col: 3, row: 2 },
  ],
  steps: [
    { edges: [["user", "lb"]], text: "The browser sends a request" },
    { edges: [["lb", "api1"], ["lb", "api2"]], text: "The load balancer spreads requests across two API servers" },
    { edges: [["api1", "cache"]], text: "A cache hit answers right away" },
    { edges: [["api2", "db"]], text: "A cache miss reads from the database" },
    { edges: [["api1", "user"]], text: "The response goes back to the browser" },
  ],
};
