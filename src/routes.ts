import { index, route, type RouteConfig } from "@react-router/dev/routes"

export default [
  index("routes/_index.tsx"),
  route("chat/:chatId", "routes/chat.$chatId.tsx"),
] satisfies RouteConfig
