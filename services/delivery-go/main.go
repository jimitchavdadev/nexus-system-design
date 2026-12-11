package main

import (
	"encoding/json"
	"log"
	"net/http"
	"nexus/delivery-go/matcher"
	"os"
)

func main() {
	port := os.Getenv("DELIVERY_GO_PORT")
	if port == "" {
		port = "8104"
	}

	mux := http.NewServeMux()
	mux.HandleFunc("GET /health", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]string{"status": "ok", "service": "delivery-go"})
	})
	mux.HandleFunc("POST /assign", func(w http.ResponseWriter, r *http.Request) {
		var req matcher.MatchRequest
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "invalid json", http.StatusBadRequest)
			return
		}
		res, err := matcher.AssignOptimal(req)
		if err != nil {
			http.Error(w, err.Error(), http.StatusConflict)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(res)
	})

	addr := "127.0.0.1:" + port
	log.Printf("delivery-go listening on %s", addr)
	log.Fatal(http.ListenAndServe(addr, mux))
}
