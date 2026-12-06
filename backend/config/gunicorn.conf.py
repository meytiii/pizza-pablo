"""Gunicorn production configuration.

Run from the backend directory (the one containing ``manage.py``)::

    gunicorn -c config/gunicorn.conf.py config.wsgi:application

The storefront order tracker and the backoffice kitchen monitor keep HTTP
connections open as Server-Sent Events streams. A sync worker blocks for the
whole lifetime of each stream, so the default worker class here is ``gthread``
with several threads per worker. If you prefer a fully async worker, install
``gevent`` and set ``GUNICORN_WORKER_CLASS=gevent`` (``worker_connections``
then applies); otherwise keep enough threads/workers for the expected number
of simultaneously open kitchen and customer streams.
"""

from __future__ import annotations

import multiprocessing
import os

#: Loopback only by default: Nginx terminates TLS and proxies to Gunicorn.
bind = os.environ.get("GUNICORN_BIND", "127.0.0.1:8000")

#: Two workers per CPU plus one is a safe default for small VPS deployments.
workers = int(
    os.environ.get(
        "GUNICORN_WORKERS", multiprocessing.cpu_count() * 2 + 1
    )
)

#: SSE requires either threads (gthread) or greenlets (gevent).
worker_class = os.environ.get("GUNICORN_WORKER_CLASS", "gthread")
threads = int(os.environ.get("GUNICORN_THREADS", "4"))
worker_connections = int(os.environ.get("GUNICORN_WORKER_CONNECTIONS", "1000"))

#: A request that takes longer than this is killed (keep it above the slowest
#: real request; SSE responses stream and do not hit the request timeout).
timeout = int(os.environ.get("GUNICORN_TIMEOUT", "60"))
graceful_timeout = int(os.environ.get("GUNICORN_GRACEFUL_TIMEOUT", "30"))
keepalive = int(os.environ.get("GUNICORN_KEEPALIVE", "5"))

#: Recycle workers to bound memory growth from image processing and long-lived
#: Python processes. Jitter avoids all workers restarting at once.
max_requests = int(os.environ.get("GUNICORN_MAX_REQUESTS", "1000"))
max_requests_jitter = int(os.environ.get("GUNICORN_MAX_REQUESTS_JITTER", "100"))

#: Log to stdout/stderr so systemd/journald captures everything.
accesslog = "-"
errorlog = "-"
loglevel = os.environ.get("GUNICORN_LOG_LEVEL", "info")
capture_output = True
