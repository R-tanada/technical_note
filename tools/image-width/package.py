"""Build the local image-width VSIX with Python's standard library."""
import json
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

folder = Path(__file__).parent
package = json.loads((folder / "package.json").read_text("utf8"))
with ZipFile(folder / "image-width.vsix", "w", ZIP_DEFLATED) as archive:
    archive.writestr("[Content_Types].xml", """<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="json" ContentType="application/json"/>
<Default Extension="js" ContentType="application/javascript"/>
<Default Extension="vsixmanifest" ContentType="text/xml"/>
</Types>""")
    archive.writestr("extension.vsixmanifest", f"""<PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011">
<Metadata>
<Identity Language="en-US" Id="{package['name']}" Version="{package['version']}" Publisher="{package['publisher']}"/>
<DisplayName>{package['displayName']}</DisplayName>
<Description>{package['description']}</Description>
<Properties><Property Id="Microsoft.VisualStudio.Code.Engine" Value="{package['engines']['vscode']}"/></Properties>
</Metadata>
<Installation><InstallationTarget Id="Microsoft.VisualStudio.Code"/></Installation>
<Dependencies/>
<Assets><Asset Type="Microsoft.VisualStudio.Code.Manifest" Path="extension/package.json" Addressable="true"/></Assets>
</PackageManifest>""")
    for filename in ("package.json", "extension.js", "width.js", "caption.js", "decoration.js"):
        archive.write(folder / filename, "extension/" + filename)
    archive.write(folder.parents[1] / "assets/js/table-model.js", "extension/table-model.js")
