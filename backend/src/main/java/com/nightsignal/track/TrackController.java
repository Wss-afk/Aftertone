package com.nightsignal.track;

import java.io.IOException;
import java.net.URI;
import java.util.List;
import org.springframework.core.io.*;
import org.springframework.core.io.support.ResourceRegion;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.context.request.WebRequest;

@RestController
@RequestMapping("/api/v1/tracks")
public class TrackController {
    private final TrackService service;
    private final TrackStorage storage;

    public TrackController(TrackService service, TrackStorage storage) {
        this.service = service;
        this.storage = storage;
    }

    @GetMapping
    public List<TrackResponse> list() { return service.list(); }

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<TrackResponse> upload(@RequestPart("file") MultipartFile file,
            @RequestParam(defaultValue = "false") boolean skipDuplicates) {
        TrackResponse track = service.upload(file, skipDuplicates);
        return ResponseEntity.created(URI.create("/api/v1/tracks/" + track.id())).body(track);
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@PathVariable long id) {
        service.delete(id);
        return ResponseEntity.noContent().build();
    }

    @PatchMapping(value = "/{id}", consumes = MediaType.APPLICATION_JSON_VALUE)
    public TrackResponse rename(@PathVariable long id, @RequestBody RenameTrackRequest request) {
        return service.rename(id, request.title(), request.artist(), request.album());
    }

    @PutMapping(value = "/{id}/information", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public TrackResponse information(@PathVariable long id, @RequestParam String title,
            @RequestParam String artist, @RequestParam String album,
            @RequestPart(value = "cover", required = false) MultipartFile cover,
            @RequestParam(defaultValue = "false") boolean removeCover) {
        return service.updateInformation(id, title, artist, album, cover, removeCover);
    }

    @PatchMapping(value = "/{id}/favorite", consumes = MediaType.APPLICATION_JSON_VALUE)
    public FavoriteTrackResponse favorite(@PathVariable long id, @RequestBody FavoriteTrackRequest request) {
        return service.setFavorite(id, request.favorite());
    }

    @GetMapping("/{id}/cover")
    public ResponseEntity<byte[]> cover(@PathVariable long id, @RequestParam(value = "v", required = false) String version,
            WebRequest request) {
        var image = service.cover(id, version, request::checkNotModified);
        var response = ResponseEntity.status(image.isPresent() ? HttpStatus.OK : HttpStatus.NOT_MODIFIED)
                .header("X-Content-Type-Options", "nosniff")
                .header(HttpHeaders.CACHE_CONTROL, "private, no-cache");
        return image.isEmpty() ? response.build() : response.contentType(MediaType.IMAGE_JPEG).body(image.get());
    }

    @GetMapping(value = "/{id}/audio", headers = "!Range")
    public ResponseEntity<Resource> audio(@PathVariable long id) {
        return ResponseEntity.ok().headers(audioHeaders()).body(audioResource(id));
    }

    @GetMapping(value = "/{id}/audio", headers = "Range")
    public ResponseEntity<List<ResourceRegion>> audioRange(@PathVariable long id,
            @RequestHeader("Range") String range) throws IOException {
        Resource resource = audioResource(id);
        try {
            var ranges = HttpRange.parseRanges(range);
            if (ranges.isEmpty()) throw new IllegalArgumentException();
            var regions = HttpRange.toResourceRegions(ranges, resource);
            return ResponseEntity.status(HttpStatus.PARTIAL_CONTENT).headers(audioHeaders()).body(regions);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.status(HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE)
                    .header(HttpHeaders.CONTENT_RANGE, "bytes */" + resource.contentLength())
                    .header(HttpHeaders.ACCEPT_RANGES, "bytes").build();
        }
    }

    private Resource audioResource(long id) {
        return new FileSystemResource(storage.read(service.find(id).getStorageKey()));
    }

    private static HttpHeaders audioHeaders() {
        var headers = new HttpHeaders();
        headers.setContentType(MediaType.parseMediaType("audio/mpeg"));
        headers.set(HttpHeaders.ACCEPT_RANGES, "bytes");
        headers.setCacheControl("private, max-age=3600");
        return headers;
    }
}
