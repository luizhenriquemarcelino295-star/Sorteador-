@echo off
chcp 65001 >nul
title Sorteio Especial - WincashBR + 2M
cd /d "%~dp0"

where python >nul 2>nul
if %errorlevel%==0 (
    python server.py %*
    goto :fim
)
where py >nul 2>nul
if %errorlevel%==0 (
    py -3 server.py %*
    goto :fim
)
echo.
echo  Python nao foi encontrado neste computador.
echo  Instale o Python 3 em https://www.python.org/downloads/
echo  (marque a opcao "Add Python to PATH" durante a instalacao).
echo.
pause
:fim
