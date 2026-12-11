package lockfree

import (
	"sync"
	"testing"
)

func TestAtomicCounterLinearizableUnderContention(t *testing.T) {
	var ac AtomicCounter
	var wg sync.WaitGroup
	for g := 0; g < 8; g++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for i := 0; i < 1000; i++ {
				ac.Inc()
			}
		}()
	}
	wg.Wait()
	if ac.Load() != 8000 {
		t.Fatalf("expected 8000, got %d", ac.Load())
	}
}
