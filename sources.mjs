import {loadPyPI} from './pypi.mjs';
import {actions, community, copr, coprURL, homebrew, piwheels, releases, snapMap, winget} from './public.mjs';

const repo = 'https://github.com/igorbispo99/ParrotIA';
const source = (id,name,group,kind,url,minutes,load) => ({id,name,group,kind,url,minutes,load});
export const sources = [
  source('pypi','PyPI','Python package index','unattributed','https://pypistats.org/packages/parrotia',1440,loadPyPI),
  source('releases','GitHub Releases','Desktop and CLI assets','unattributed',repo+'/releases',15,releases),
  source('actions','GitHub Actions','Repository automation','automation',repo+'/actions',15,actions),
  source('fedora','Fedora COPR','Linux packages','unattributed',coprURL,60,copr),
  source('brew','Homebrew','macOS cask','unattributed','https://formulae.brew.sh/analytics/cask-install/30d/',1440,homebrew),
  source('piwheels','piwheels','Raspberry Pi packages','unattributed','https://www.piwheels.org/project/parrotia/',1440,piwheels),
  source('geography','Snap Store map','Public installed-base shares','context','https://snapcraft.io/parrotia',360,snapMap),
  source('community','GitHub repository','Community interest','context',repo,30,community),
  source('winget','WinGet','Windows manifest','context','https://github.com/microsoft/winget-pkgs/pull/486056',120,winget),
];
