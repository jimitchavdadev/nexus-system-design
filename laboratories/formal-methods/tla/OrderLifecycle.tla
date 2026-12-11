---- MODULE OrderLifecycle ----
EXTENDS Naturals

VARIABLES orderStatus, stockHeld, paymentStatus, retryMsg

vars == <<orderStatus, stockHeld, paymentStatus, retryMsg>>

Init ==
  /\ orderStatus = "PENDING_PAYMENT"
  /\ stockHeld = TRUE
  /\ paymentStatus = "PROCESSING"
  /\ retryMsg = 0

PaymentSucceeds ==
  /\ orderStatus = "PENDING_PAYMENT"
  /\ paymentStatus = "PROCESSING"
  /\ paymentStatus' = "SUCCEEDED"
  /\ UNCHANGED <<orderStatus, stockHeld, retryMsg>>

PaymentFails ==
  /\ orderStatus = "PENDING_PAYMENT"
  /\ paymentStatus = "PROCESSING"
  /\ paymentStatus' = "FAILED"
  /\ stockHeld' = FALSE
  /\ orderStatus' = "FAILED"
  /\ UNCHANGED retryMsg

ConfirmOrder ==
  /\ orderStatus = "PENDING_PAYMENT"
  /\ paymentStatus = "SUCCEEDED"
  /\ stockHeld = TRUE
  /\ orderStatus' = "CONFIRMED"
  /\ UNCHANGED <<stockHeld, paymentStatus, retryMsg>>

DownstreamFailCompensate ==
  /\ orderStatus = "PENDING_PAYMENT"
  /\ paymentStatus = "SUCCEEDED"
  /\ paymentStatus' = "REFUNDED"
  /\ stockHeld' = FALSE
  /\ orderStatus' = "FAILED"
  /\ UNCHANGED retryMsg

CancelConfirmed ==
  /\ orderStatus = "CONFIRMED"
  /\ paymentStatus = "SUCCEEDED"
  /\ orderStatus' = "CANCELLED"
  /\ paymentStatus' = "REFUNDED"
  /\ stockHeld' = FALSE
  /\ UNCHANGED retryMsg

FulfillConfirmed ==
  /\ orderStatus = "CONFIRMED"
  /\ orderStatus' = "FULFILLED"
  /\ UNCHANGED <<stockHeld, paymentStatus, retryMsg>>

DuplicateConfirmRetry ==
  /\ retryMsg < 2
  /\ retryMsg' = retryMsg + 1
  /\ UNCHANGED <<orderStatus, stockHeld, paymentStatus>>

TerminalStutter ==
  /\ orderStatus \in {"FULFILLED", "CANCELLED", "FAILED"}
  /\ UNCHANGED vars

Next ==
  \/ PaymentSucceeds
  \/ PaymentFails
  \/ ConfirmOrder
  \/ DownstreamFailCompensate
  \/ CancelConfirmed
  \/ FulfillConfirmed
  \/ DuplicateConfirmRetry
  \/ TerminalStutter

ConfirmedRequiresPaymentAndStock ==
  (orderStatus \in {"CONFIRMED", "FULFILLED"}) => (paymentStatus = "SUCCEEDED" /\ stockHeld = TRUE)

FailedOrCancelledReleasesStock ==
  (orderStatus \in {"FAILED", "CANCELLED"}) => (stockHeld = FALSE /\ paymentStatus \in {"FAILED", "REFUNDED"})

Spec == Init /\ [][Next]_vars
====
