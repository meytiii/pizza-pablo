from __future__ import annotations

from typing import Any

from rest_framework.renderers import BaseRenderer


class ServerSentEventsRenderer(BaseRenderer):
    """Renderer that lets DRF negotiate ``Accept: text/event-stream``.

    SSE views return a ``StreamingHttpResponse`` themselves; this renderer only
    exists so content negotiation does not reject native ``EventSource``
    requests with HTTP 406 before the view runs.
    """

    media_type = "text/event-stream"
    format = "event-stream"
    charset = "utf-8"

    def render(
        self,
        data: Any,
        accepted_media_type: str | None = None,
        renderer_context: dict[str, Any] | None = None,
    ) -> str:
        return data if isinstance(data, str) else ""
