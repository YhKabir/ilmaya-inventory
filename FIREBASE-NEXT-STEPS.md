# Firebase production connection — pending project credentials

The local build is not connected to Firebase. A real shared stock database must not be simulated with browser Local Storage. Before production:

1. Create a Firebase project and provide its web app configuration.
2. Enable Firebase Authentication (email/password) and Firestore.
3. Create one business document and seed the first Owner membership from the Firebase console/admin environment.
4. Store users under `businesses/{businessId}/members/{uid}` with `active`, `role`, and explicit `permissions` fields. Never let a user grant themselves permissions.
5. Store product designs and variants separately; stock changes must be immutable movement records.
6. Perform purchase/sale/return writes through trusted Cloud Functions or Firestore transactions. Validate stock atomically on the server to prevent concurrent overselling.
7. Store image files in Firebase Storage; save only storage paths in Firestore.
8. Implement an IndexedDB outbox with UUID idempotency keys for offline operations. On reconnect, sync in order; the server validates membership, permissions, and available stock. Reject/hold conflicts rather than silently making stock negative.
9. Add automated tests for concurrent sales, duplicate sync retries, revoked members, return reversals, weighted-average cost, and invoice immutability.

Do not deploy the example config or enable public Firestore rules. No Firebase credentials were present in this project, so this connection cannot be completed or truthfully tested yet.
