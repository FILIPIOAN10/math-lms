# The two images the browser tests start (docker-compose.prod.yml, services backend and frontend), built side by side
# and from the layers ci.yml ("Docker images build") saved on main: what did not change is not built again. Only read
# here, never written. The tags are the ones compose uses when BACKEND_IMAGE / FRONTEND_IMAGE are not set.
group "default" {
  targets = ["backend", "frontend"]
}

target "backend" {
  context    = "./backend"
  tags       = ["mathlms-backend:local"]
  cache-from = ["type=gha,scope=backend"]
}

target "frontend" {
  context    = "./frontend"
  tags       = ["mathlms-frontend:local"]
  cache-from = ["type=gha,scope=frontend"]
}
