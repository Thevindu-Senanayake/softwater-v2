package com.softwater.customers.api;

import com.softwater.platform.api.installment.PostedInstallment;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/**
 * Write side of installment billing (D-003). Both methods run in the CALLER'S transaction (propagation MANDATORY).
 * markPosted sets every listed installment to POSTED (no precondition on its previous status: v1 quirk Q6 selects
 * without a status check), stamps postedAt/billId/runId, adds each amount to the parent's posted_amount, flips the
 * listed concessions SCHEDULE to POSTED, and moves each listed reconnect fee to POSTED with billId/runId.
 * unpostByBills reverses exactly that for the given bills (installments back to SCHEDULE, parent posted_amount reduced,
 * reconnect fees back to their prior status, concessions back to SCHEDULE when they were first posted by these bills).
 */
public interface ChargePlanPosting {
    record ReconnectPosting(UUID reconnectId, UUID billId) {
    }

    record MarkPostedCommand(UUID orgId, UUID runId, Instant postedAt, List<PostedInstallment> installments,
                             Set<UUID> concessionIdsPosted, List<ReconnectPosting> reconnects) {
        public MarkPostedCommand {
            installments = installments == null ? List.of() : List.copyOf(installments);
            concessionIdsPosted = concessionIdsPosted == null ? Set.of() : Set.copyOf(concessionIdsPosted);
            reconnects = reconnects == null ? List.of() : List.copyOf(reconnects);
        }
    }

    void markPosted(MarkPostedCommand command);

    void unpostByBills(UUID orgId, Collection<UUID> billIds);
}
