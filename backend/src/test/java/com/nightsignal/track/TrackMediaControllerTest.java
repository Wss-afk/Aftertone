package com.nightsignal.track;

import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;
import java.nio.file.Path;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.PlatformTransactionManager;

class TrackMediaControllerTest {
    private final TrackArtworkRepository artwork = mock(TrackArtworkRepository.class);
    private final Track track = new Track("Test", "test-tone.mp3", "test-tone.mp3", 1);
    private final Path file = Path.of("src/test/resources/test-tone.mp3");
    private MockMvc mvc;

    @BeforeEach void setup() {
        var tracks = mock(TrackRepository.class);
        var storage = mock(TrackStorage.class);
        when(tracks.findById(7L)).thenReturn(Optional.of(track));
        when(storage.read(track.getStorageKey())).thenReturn(file);
        track.setCoverVersion("current");
        var service = new TrackService(tracks, storage, mock(PlatformTransactionManager.class), artwork);
        mvc = MockMvcBuilders.standaloneSetup(new TrackController(service, storage))
                .setControllerAdvice(new ApiErrors()).build();
    }

    @Test void conditionalCoverSkipsImageReadButStillValidatesTheUrlAndTrack() throws Exception {
        String path = "/api/v1/tracks/7/cover";
        mvc.perform(get(path + "?v=current").header("If-None-Match", "W/\"current\""))
                .andExpect(status().isNotModified()).andExpect(header().string("ETag", "\"current\""))
                .andExpect(header().string("Cache-Control", "private, no-cache"))
                .andExpect(content().bytes(new byte[0]));
        mvc.perform(get(path + "?v=old").header("If-None-Match", "\"old\"")).andExpect(status().isNotFound());
        track.setDeleting(true);
        mvc.perform(get(path).header("If-None-Match", "*")).andExpect(status().isNotFound());
        verifyNoInteractions(artwork);
    }

    @Test void newCoverIsReturnedWithItsValidator() throws Exception {
        byte[] image = { 1, 2, 3 };
        when(artwork.findById(7L)).thenReturn(Optional.of(new TrackArtwork(7, image)));
        mvc.perform(get("/api/v1/tracks/7/cover").header("If-None-Match", "\"old\""))
                .andExpect(status().isOk()).andExpect(header().string("ETag", "\"current\""))
                .andExpect(content().contentType("image/jpeg")).andExpect(content().bytes(image));
    }

    @Test void streamsWholeAudioAndValidRangesAndRejectsBadRanges() throws Exception {
        String path = "/api/v1/tracks/7/audio";
        byte[] bytes = java.nio.file.Files.readAllBytes(file);
        mvc.perform(get(path)).andExpect(status().isOk()).andExpect(content().bytes(bytes));
        mvc.perform(get(path).header("Range", "bytes=10-17"))
                .andExpect(status().isPartialContent()).andExpect(header().string("Accept-Ranges", "bytes"))
                .andExpect(header().string("Content-Range", "bytes 10-17/" + bytes.length))
                .andExpect(content().bytes(java.util.Arrays.copyOfRange(bytes, 10, 18)));
        mvc.perform(get(path).header("Range", "bytes=-5")).andExpect(status().isPartialContent())
                .andExpect(content().bytes(java.util.Arrays.copyOfRange(bytes, bytes.length - 5, bytes.length)));
        mvc.perform(get(path).header("Range", "bytes=0-5,10-12")).andExpect(status().isPartialContent())
                .andExpect(content().contentTypeCompatibleWith("multipart/byteranges"));
        for (String range : new String[] { "bytes=", "bytes=abc", "bytes=" + bytes.length + "-" }) {
            mvc.perform(get(path).header("Range", range)).andExpect(status().isRequestedRangeNotSatisfiable())
                    .andExpect(header().string("Content-Range", "bytes */" + bytes.length));
        }
    }
}
