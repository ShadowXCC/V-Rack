V-Racks: self hostable web app that lets users create virtual racks, and detail what is in each slot (full stack: hardware, operating system, software, etc) designed from the start for opensource (public github) and easily deployed by a user in their Homelab. This should be built to a standard to be used as a part of individual's resumes/portfolios.

Pages:
- The main piece should be the virtual rack page, showcasing what the user/hoster is running in their lab. This essentially should be a looping slideshow.
- Builtin configuration tool: used to configure/modify/setup the rack. This cannot/should not be publicly accessible and should involve proper security to ensure only the user/hoster is able to make changes.
- Page for user to explain their homelab choices and other things they might want to talk about. Have an editor in the config page.
- Evolution of the rack, maybe git-like version history of the past edits to the racks. Past history should be editable in configuration tool.

On the virtual rack page, each rack should contain multiple items with a high level title on them. Each of the items in the rack should be clickable to open a panel detailing the hardware and software stack of the selected item. The panels should open to the right side of the rack, and should change based on which item is selected. This panel should default to nothing shown, and have the rack centered when there is no informational panel. The rack themselves should have an informational panel attached to the title of the rack detailing the purpose of the rack, with a place to upload an optional image of the rack.

There should be both standardized rack types and non-standard "racks". Networking should be able to transcend between racks to accurately represent the connections between them.

Supported Standard Rack Types:
- Standard 19 inch rack
- 10 inch rack
- 5 inch racks
- More to come
The hole shape/mounting hardware should for these racks should be selectable between: square hole and circle hole, with cagenut/rack studs/bolts

Supported Non-Standard Rack Types:
- Cloud services
- Ikea Ones (lack rack, more research is required)
- Tables with things just sitting on them
- More to come

Should support full PC towers sitting next to/on the racks(both standard and non-standard)/floor/freestanding or surfaceless.

Supported Hardware (some rack mount, some sit on shelves or tables or tops of racks):
- Rack shelves, with the ability to assign either entire devices lacking rack mount hardware or devices sitting on them. These should not take up a rack unit of space, but just enable further expansion onto it.
- Switches
- Router (ISP/aftermarket "gaming"/rack mount variants)
- Firewalls
- Other networking equipment
- Full PC towers (both custom builds and Dell/HP/Supermicro/Other big companies)
- Rack Mount Server (Dell/HP/Supermicro/Other big companies/Xserves/custom chassis)
- Raspberry Pi's (all variants and clone boards)
- Mini Dell/HP/Lenovo/other PCs
- Generic hardware where a user gets to select rack units tall and define custom parameters
- Monitor (mounted/placed inside rack, on top of rack/table)
- KVM (integrated monitor, kb, mouse slide out/small standalones like PiKVM/other networked ones/kb and mouse)
- PDUs and powerstrips
- Diskshelves (specify a rack unit count and harddrive count/size)
- Full Ubiquiti stack
- Mac Minis and Studios
- Cable pass throughs/brush panels
- Patch panels (both standard configs and custom ones using keystones)
- More to come

Each piece/type of hardware should have varying config settings based on the type. Specific hardware and their specific hardware setups should be preferred instead of generic when possible.

The settings for servers should include: 
- CPU (name, brand, cores, clock/boost speed)
- RAM (name, part number, module count, amount of memory per module, speed, channels)
- Storage (protocol, cabling, count, storage amount). T
- PCIE cards (GPUs, network cards, HBAs, RAID cards). These will need to have further details configurable based on type (PCIE gen, lane count, bandwidth computed by prior two).
- PSU (wattage, brand, name)
- CPU cooler (brand, name)
- Fans

Generic Switch Settings:
- Port count per speed per port type

Supported Network Cabling:
- Cat 5/6 (into rj45 or SFP modules)
- DAC (SFP, SFP+, QSFP...)
- Fiber (varying types and speeds of both connectors and cables)
- Detail ISP and upload/download speed
- More to come

Supported OSes:
- Proxmox Virtual Environment
- HyperV
- ESXI (various versions)
- Variety of Linux flavors
- Windows (various versions)
- Option to define custom
- More to come

Currently the "images" in the rack will have to be placeholder, plain rectangles (or other placeholder structure) but I will work on getting more representative images to replace these with.

Important Other Features:
- Proper attribution back to the github for this project, likely in the footnote (maybe some other places)

Future:
