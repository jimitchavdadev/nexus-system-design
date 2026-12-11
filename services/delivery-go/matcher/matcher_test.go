package matcher

import "testing"

func TestAssignOptimalSelectsClosestLowLoadCourier(t *testing.T) {
	req := MatchRequest{
		OrderID:   "ord-1",
		PickupLat: 12.9716,
		PickupLng: 77.5946,
		Priority:  2,
		Candidates: []Candidate{
			{ID: "far-free", Lat: 13.08, Lng: 77.70, ActiveLoad: 0, Rating: 4.9, Available: true},
			{ID: "near-busy", Lat: 12.972, Lng: 77.595, ActiveLoad: 5, Rating: 4.7, Available: true},
			{ID: "near-free", Lat: 12.973, Lng: 77.596, ActiveLoad: 0, Rating: 4.8, Available: true},
			{ID: "offline", Lat: 12.9716, Lng: 77.5946, ActiveLoad: 0, Rating: 5.0, Available: false},
		},
	}
	res, err := AssignOptimal(req)
	if err != nil {
		t.Fatalf("unexpected err: %v", err)
	}
	if res.CourierID != "near-free" {
		t.Fatalf("expected near-free, got %s", res.CourierID)
	}
}
