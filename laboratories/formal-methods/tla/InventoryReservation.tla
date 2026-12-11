---- MODULE InventoryReservation ----
EXTENDS Naturals, FiniteSets

CONSTANT Buyers, InitialStock

VARIABLES available, reserved, committed, heldBy, msgs

vars == <<available, reserved, committed, heldBy, msgs>>

Init ==
  /\ available = InitialStock
  /\ reserved = 0
  /\ committed = 0
  /\ heldBy = [b \in Buyers |-> 0]
  /\ msgs = {}

SendReserve(b) ==
  /\ msgs' = msgs \cup {[type |-> "RESERVE", buyer |-> b]}
  /\ UNCHANGED <<available, reserved, committed, heldBy>>

DuplicateMessage ==
  /\ msgs /= {}
  /\ \E m \in msgs: msgs' = msgs \cup {m}
  /\ UNCHANGED <<available, reserved, committed, heldBy>>

DropMessage ==
  /\ msgs /= {}
  /\ \E m \in msgs: msgs' = msgs \ {m}
  /\ UNCHANGED <<available, reserved, committed, heldBy>>

ProcessReserve ==
  \E m \in msgs:
    /\ m.type = "RESERVE"
    /\ LET b == m.buyer IN
       IF heldBy[b] = 0 /\ available >= 1
       THEN /\ available' = available - 1
            /\ reserved' = reserved + 1
            /\ heldBy' = [heldBy EXCEPT ![b] = 1]
            /\ msgs' = msgs \ {m}
            /\ UNCHANGED committed
       ELSE /\ msgs' = msgs \ {m}
            /\ UNCHANGED <<available, reserved, committed, heldBy>>

CommitBuyer(b) ==
  /\ heldBy[b] = 1
  /\ reserved >= 1
  /\ reserved' = reserved - 1
  /\ committed' = committed + 1
  /\ heldBy' = [heldBy EXCEPT ![b] = 2]
  /\ UNCHANGED <<available, msgs>>

ReleaseBuyer(b) ==
  /\ heldBy[b] = 1
  /\ reserved >= 1
  /\ reserved' = reserved - 1
  /\ available' = available + 1
  /\ heldBy' = [heldBy EXCEPT ![b] = 0]
  /\ UNCHANGED <<committed, msgs>>

Next ==
  \/ \E b \in Buyers: SendReserve(b) \/ CommitBuyer(b) \/ ReleaseBuyer(b)
  \/ ProcessReserve
  \/ DuplicateMessage
  \/ DropMessage

NoOverselling == (reserved + committed) <= InitialStock
Conservation == (available + reserved + committed) = InitialStock
NonNegative == available >= 0 /\ reserved >= 0 /\ committed >= 0

Spec == Init /\ [][Next]_vars
====
