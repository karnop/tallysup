# Stage 1: Build static Go binary
FROM golang:1.25-bookworm AS go-builder

WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download

COPY . .
RUN CGO_ENABLED=0 GOOS=linux go build -ldflags="-s -w" -o /lekhadesk-server .

# Stage 2: Minimal Python + Go runtime
FROM python:3.11-slim-bookworm

WORKDIR /app

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY --from=go-builder /lekhadesk-server ./lekhadesk-server
COPY parse_statement.py ./parse_statement.py

EXPOSE 8080

CMD ["./lekhadesk-server"]
