@echo off
chcp 65001 >nul
echo Ouverture du port TCP 3000 (reseau prive LAN) pour Mini-ERP Stock ^& Facturation...
netsh advfirewall firewall show rule name="Mini-ERP Stock LAN (TCP 3000)" >nul 2>&1
if %errorlevel%==0 (
  echo La regle pare-feu existe deja.
) else (
  netsh advfirewall firewall add rule name="Mini-ERP Stock LAN (TCP 3000)" dir=in action=allow protocol=TCP localport=3000 profile=private
  if %errorlevel%==0 (
    echo Regle ajoutee avec succes. Les autres PC du reseau local peuvent acceder au port 3000.
  ) else (
    echo Echec : executez ce script en tant qu'Administrateur.
  )
)
pause
