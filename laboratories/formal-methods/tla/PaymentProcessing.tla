---- MODULE PaymentProcessing ----
EXTENDS Naturals

CONSTANT Orders

VARIABLES state, captureCount, retries, netQueue

vars == <<state, captureCount, retries, netQueue>>

Init ==
  /\ state = [o \in Orders |-> "CREATED"]
  /\ captureCount = [o \in Orders |-> 0]
  /\ retries = 0
  /\ netQueue = {}

SendCharge(o) ==
  /\ retries < 4
  /\ netQueue' = netQueue \cup {[op |-> "CHARGE", order |-> o]}
  /\ retries' = retries + 1
  /\ UNCHANGED <<state, captureCount>>

StartProcessing ==
  \E m \in netQueue:
    /\ m.op = "CHARGE"
    /\ IF state[m.order] \in {"CREATED", "FAILED"}
       THEN /\ state' = [state EXCEPT ![m.order] = "PROCESSING"]
            /\ UNCHANGED <<captureCount, retries, netQueue>>
       ELSE /\ netQueue' = netQueue \ {m}
            /\ UNCHANGED <<state, captureCount, retries>>

SucceedCharge(o) ==
  /\ state[o] = "PROCESSING"
  /\ state' = [state EXCEPT ![o] = "SUCCEEDED"]
  /\ captureCount' = [captureCount EXCEPT ![o] = @ + 1]
  /\ UNCHANGED <<retries, netQueue>>

FailCharge(o) ==
  /\ state[o] = "PROCESSING"
  /\ state' = [state EXCEPT ![o] = "FAILED"]
  /\ UNCHANGED <<captureCount, retries, netQueue>>

StartRefund(o) ==
  /\ state[o] = "SUCCEEDED"
  /\ state' = [state EXCEPT ![o] = "REFUND_PENDING"]
  /\ UNCHANGED <<captureCount, retries, netQueue>>

CompleteRefund(o) ==
  /\ state[o] = "REFUND_PENDING"
  /\ state' = [state EXCEPT ![o] = "REFUNDED"]
  /\ UNCHANGED <<captureCount, retries, netQueue>>

TerminalStutter ==
  /\ \A o \in Orders: state[o] \in {"SUCCEEDED", "FAILED", "REFUNDED"}
  /\ UNCHANGED vars

Next ==
  \/ \E o \in Orders:
       \/ SendCharge(o)
       \/ StartProcessing
       \/ SucceedCharge(o)
       \/ FailCharge(o)
       \/ StartRefund(o)
       \/ CompleteRefund(o)
  \/ TerminalStutter
  \/ (retries = 4 /\ netQueue = {} /\ UNCHANGED vars)

AtMostOneCapture == \A o \in Orders: captureCount[o] <= 1
ValidStates == \A o \in Orders: state[o] \in {"CREATED", "PROCESSING", "SUCCEEDED", "FAILED", "REFUND_PENDING", "REFUNDED"}

Spec == Init /\ [][Next]_vars
====
