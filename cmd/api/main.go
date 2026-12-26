package main

import (
	"log"
	"net/http"
	"os"

	"rest-api/internal/adapter/httpapi"
	"rest-api/internal/adapter/memory"
	"rest-api/internal/usecase"
)

func main() {
	items := usecase.NewItemService(memory.NewItemRepo())
	auth := usecase.NewAuthService(memory.NewUserRepo(), os.Getenv("AUTH_SECRET"))
	srv := httpapi.NewServer(items, auth)
	addr := os.Getenv("ADDR")
	if addr == "" {
		addr = ":8000"
	}
	log.Fatal(http.ListenAndServe(addr, srv.Handler()))
}
