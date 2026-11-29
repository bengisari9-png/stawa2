# Stawa: PowerShell sunucusunu Linux'ta (Render) calistirir.
# .NET 8 SDK kalibi PowerShell 7'yi (pwsh) hazir icerir.
FROM mcr.microsoft.com/dotnet/sdk:8.0

ENV DOTNET_CLI_TELEMETRY_OPTOUT=1 \
    POWERSHELL_TELEMETRY_OPTOUT=1 \
    STAWA_DATA_DIR=/app/storage

WORKDIR /app
COPY . .
RUN mkdir -p /app/storage

# Render PORT ortam degiskenini verir (varsayilan 10000); sunucu onu okur ve tum adreslerde dinler
EXPOSE 10000
CMD ["pwsh", "-NoLogo", "-NoProfile", "-File", "/app/server.ps1"]
