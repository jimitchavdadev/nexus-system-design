package matcher

import (
	"errors"
	"math"
)

type Candidate struct {
	ID         string  `json:"id"`
	Lat        float64 `json:"lat"`
	Lng        float64 `json:"lng"`
	ActiveLoad int     `json:"activeLoad"`
	Rating     float64 `json:"rating"`
	Available  bool    `json:"available"`
}

type MatchRequest struct {
	OrderID    string      `json:"orderId"`
	PickupLat  float64     `json:"pickupLat"`
	PickupLng  float64     `json:"pickupLng"`
	Priority   int         `json:"priority"`
	Candidates []Candidate `json:"candidates"`
}

type MatchResponse struct {
	CourierID  string  `json:"courierId"`
	DistanceKm float64 `json:"distanceKm"`
	EtaMinutes int     `json:"etaMinutes"`
	Score      float64 `json:"score"`
}

func HaversineKm(lat1, lng1, lat2, lng2 float64) float64 {
	const earthR = 6371.0
	dLat := (lat2 - lat1) * math.Pi / 180.0
	dLng := (lng2 - lng1) * math.Pi / 180.0
	a := math.Sin(dLat/2)*math.Sin(dLat/2) +
		math.Cos(lat1*math.Pi/180.0)*math.Cos(lat2*math.Pi/180.0)*
			math.Sin(dLng/2)*math.Sin(dLng/2)
	return earthR * 2.0 * math.Atan2(math.Sqrt(a), math.Sqrt(1.0-a))
}

func AssignOptimal(req MatchRequest) (MatchResponse, error) {
	var best *Candidate
	bestScore := math.Inf(1)
	bestDist := 0.0

	for i := range req.Candidates {
		c := &req.Candidates[i]
		if !c.Available {
			continue
		}
		dist := HaversineKm(req.PickupLat, req.PickupLng, c.Lat, c.lngValue())
		score := dist*1.5 + float64(c.ActiveLoad)*2.0 - c.Rating*0.4 - float64(req.Priority)*0.1
		if score < bestScore {
			bestScore = score
			best = c
			bestDist = dist
		}
	}
	if best == nil {
		return MatchResponse{}, errors.New("no available couriers")
	}
	eta := int(math.Round(bestDist*3.0)) + 5 + best.ActiveLoad*4
	if eta < 5 {
		eta = 5
	}
	return MatchResponse{
		CourierID:  best.ID,
		DistanceKm: math.Round(bestDist*100) / 100,
		EtaMinutes: eta,
		Score:      math.Round(bestScore*1000) / 1000,
	}, nil
}

func (c Candidate) lngValue() float64 { return c.Lng }
