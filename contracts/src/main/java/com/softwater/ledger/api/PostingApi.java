package com.softwater.ledger.api;

import java.util.List;

/**
 * THE posting contract (single owner: spec 02; D-001). Every method joins the caller's transaction (REQUIRED) and
 * throws com.softwater.platform.api.error.BusinessException with a LEDGER_* / CANNOT_FIND_ACCOUNT code.
 */
public interface PostingApi {
    /** Atomic single entry. */
    PostedEntry post(PostingCommand command);

    /**
     * All commands in ONE database transaction, all-or-nothing, result in input order. Max 2_000 commands and 10_000
     * pairs per call (else LEDGER_INVALID_POSTING). For bill-run chunks.
     */
    List<PostedEntry> postBatch(List<PostingCommand> commands);

    /** Reverses by referenceId (see ReverseCommand). A second reversal of the same reference -> LEDGER_ALREADY_REVERSED. */
    ReverseResult reverse(ReverseCommand command);

    /** Same as reverse for many references in one transaction, result in input order. Max 2_000 commands. */
    List<ReverseResult> reverseBatch(List<ReverseCommand> commands);
}
