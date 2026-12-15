package com.softwater.spike;

import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.nio.file.FileAlreadyExistsException;
import java.nio.file.Files;
import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.fail;

class TestRetrySpikeTest {
    @Test
    void passesOnTheSecondAttempt() throws IOException {
        var marker = Path.of(System.getProperty("softwater.spike.retryMarker"));
        try {
            Files.createFile(marker);
        } catch (FileAlreadyExistsException firstAttemptRecorded) {
            return;
        }
        fail("Deliberate failure on the first attempt");
    }
}
