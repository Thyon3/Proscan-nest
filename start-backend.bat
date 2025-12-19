@echo off
REM Production-Ready Backend Startup Script
REM Handles database setup, Prisma client generation, and server startup

echo ========================================
echo ThyScan Backend Startup Script
echo ========================================
echo.

REM Navigate to backend directory
cd /d "%~dp0"

echo [1/4] Checking environment...
if not exist .env (
    echo ERROR: .env file not found!
    echo Please create .env file with DATABASE_URL
    echo See .env.example for template
    pause
    exit /b 1
)
echo     Environment file found

echo.
echo [2/4] Setting up database...
node scripts/setup-database.js
if errorlevel 1 (
    echo.
    echo ERROR: Database setup failed!
    echo Please check your DATABASE_URL in .env file
    pause
    exit /b 1
)

echo.
echo [3/4] Generating Prisma Client...
call npx prisma generate
if errorlevel 1 (
    echo.
    echo ERROR: Prisma client generation failed!
    pause
    exit /b 1
)

echo.
echo [4/4] Starting backend server...
echo.
echo ========================================
echo Backend is starting...
echo Press Ctrl+C to stop the server
echo ========================================
echo.

call npm run start:dev
