import React, { useState, useContext } from "react"
import { Menu, Divider, Select, Form, DatePicker, Alert } from "antd"
import { Row, Col } from "react-bootstrap"
import useWindowDimensions from "../../custom-hooks/window-dimentions"
import styled from "styled-components"
import StickyBox from "react-sticky-box"
import CreateMenu from "../admin/fmb/create-menu/create-menu"
import ManageMenus from "../admin/fmb/manage-menus/manage-menus"
import AddAdminUser from "../admin/users/add-admin-user/add-admin-user"
import ManageAccounts from "../admin/users/manage-accounts/manage-accounts"
import ViewSubmissions from "../admin/fmb/view-submissions/view-submissions"
import ManageEnrollments from "../admin/fmb/manage-enrollments/manage-enrollments"
import CreateLabels from "../admin/fmb/create-labels/create-labels"
import MakeSelections from "../admin/fmb/make-selections/make-selections"
import ExportUsers from "../admin/users/export-users/export-users"
import ExportFamilies from "../admin/users/export-families/export-families"
import RsvpLink from "../admin/links/rsvp-link"
import CustomMessage from "../custom-message"
import { AuthContext } from "../../provider/auth-context"
import { DateContext } from "../../provider/date-context"
import { db } from "../../lib/firebase"
import { doc, getDoc, getDocs, collection } from "firebase/firestore"
const { SubMenu } = Menu
const { Option, OptGroup } = Select

const AdminMenu = ({
  handleChangePageDesktop,
  handleChangePageMobile,
  currMenuItem,
}: any) => {
  const { width } = useWindowDimensions()
  const { currUser } = useContext(AuthContext)

  const [currMenuKey, setCurrMenuKey] = useState(["fmb"])
  const canManageLinks =
    currUser.permissions.manage_links ||
    currUser.permissions.manage_admin_accounts

  const handleMenuOpenClose = (value: any) => {
    setCurrMenuKey(value)
  }

  const FullMenu = () => {
    return (
      <Menu
        onSelect={handleChangePageDesktop}
        openKeys={currMenuKey}
        onOpenChange={handleMenuOpenClose}
        selectedKeys={[currMenuItem]}
        mode={width > 991 ? "inline" : undefined}
      >
        {currUser.permissions.manage_user_accounts && (
          <SubMenu key="users" title="Users">
            <Menu.Item key="users-manage-accounts">Manage Accounts</Menu.Item>
            {currUser.permissions.manage_admin_accounts && (
              <Menu.Item key="users-add-admin-user">Add Admin User</Menu.Item>
            )}
            <Menu.Item key="users-export-users">Export Users</Menu.Item>
            <Menu.Item key="users-export-families">Export Families</Menu.Item>
          </SubMenu>
        )}

        {currUser.permissions.fmb && (
          <SubMenu key="fmb" title="Faiz-ul-Mawaid">
            <Menu.Item key="fmb-create-menu">Create Menu</Menu.Item>
            <Menu.Item key="fmb-manage-menus">Manage Menus</Menu.Item>
            <Menu.Item key="fmb-view-submissions">View Submissions</Menu.Item>
            <Menu.Item key="fmb-manage-enrollments">
              Manage Enrollments
            </Menu.Item>
            <Menu.Item key="fmb-make-selections">
              Make Selections for Families
            </Menu.Item>
            <Menu.Item key="fmb-create-labels">Create Labels</Menu.Item>
          </SubMenu>
        )}

        {canManageLinks && (
          <SubMenu key="links" title="Links">
            <Menu.Item key="links-rsvp">RSVP Link</Menu.Item>
          </SubMenu>
        )}
      </Menu>
    )
  }

  const SelectDropdownMenu = () => {
    return (
      <>
        <Row style={{ marginBottom: "2rem" }}>
          <Col xs={2}>
            <div style={{ textAlign: "center", fontSize: "1.2rem" }}>Page:</div>
          </Col>

          <Col xs={10}>
            <Form initialValues={{ mobilemenuitem: currMenuItem }}>
              <Form.Item name="mobilemenuitem">
                <Select
                  style={{ width: "100%" }}
                  onChange={(e: any) => handleChangePageMobile(e)}
                >
                  {currUser.permissions.manage_user_accounts && (
                    <OptGroup label="Users">
                      <Option value="users-manage-accounts">
                        Manage Accounts
                      </Option>
                      {currUser.permissions.manage_admin_accounts && (
                        <Option value="users-add-admin-user">
                          Add Admin User
                        </Option>
                      )}
                      <Option value="users-export-users">Export Users</Option>
                      <Option value="users-export-families">
                        Export Users
                      </Option>
                    </OptGroup>
                  )}

                  {currUser.permissions.fmb && (
                    <OptGroup label="Faiz-ul-Mawaid">
                      <Option value="fmb-create-menu">Create Menu</Option>
                      <Option value="fmb-manage-menus">Manage Menus</Option>
                      <Option value="fmb-view-submissions">
                        View Submissions
                      </Option>
                      <Option value="fmb-manage-enrollments">
                        Manage Enrollments
                      </Option>
                      <Option value="fmb-make-selections">
                        Make Selections for Families
                      </Option>
                      <Option value="fmb-create-labels">Create Labels</Option>
                    </OptGroup>
                  )}

                  {canManageLinks && (
                    <OptGroup label="Links">
                      <Option value="links-rsvp">RSVP Link</Option>
                    </OptGroup>
                  )}
                </Select>
              </Form.Item>
            </Form>
          </Col>
        </Row>
      </>
    )
  }

  if (width <= 991) {
    return <SelectDropdownMenu />
  } else {
    return (
      <StickyBox offsetTop={30}>
        <FullMenu />
      </StickyBox>
    )
  }
}

const Admin = () => {
  const [page, setPage] = useState("")
  const [menus, setMenus] = useState<any[]>([])
  const { getHijriDate } = useContext(DateContext)

  const [shouldFetchMenusFromFirebase, setShouldFetchMenusFromFirebase] =
    useState(true)

  const handleChangePageDesktop = (event: any) => {
    setPage(event.key)
  }

  const handleChangePageMobile = (value: any) => {
    setPage(value)
  }

  const getMenus = async () => {
    if (shouldFetchMenusFromFirebase) {
      let updatedMenus: any[] = []
      const hijriYear = getHijriDate().year
      try {
        const queryForFmbHijriDocRef = doc(db, "fmb", hijriYear.toString())

        const moharramPast = await getDoc(
          doc(db, "fmb", (hijriYear - 1).toString(), "menus", "moharram"),
        )

        if (moharramPast.exists()) {
          updatedMenus.push({
            ...moharramPast.data(),
            year: hijriYear,
            month: "moharram",
            isPrevMoharram: true,
          })
        }

        const yearCollection = await getDoc(queryForFmbHijriDocRef)

        if (yearCollection.exists()) {
          const menusFromFirebase = await getDocs(
            collection(db, "fmb", hijriYear.toString(), "menus"),
          )

          menusFromFirebase.forEach((docSnap: any) => {
            let formattedDocData = {
              ...docSnap.data(),
              year: docSnap.id === "moharram" ? hijriYear + 1 : hijriYear,
              month: docSnap.id,
              isPrevMoharram: false,
            }
            updatedMenus.push(formattedDocData)
          })
        } else {
          console.log()
          CustomMessage("error", "Having trouble fetching menus")
        }
      } catch (error) {
        console.log("Error getting documents", error)
      }
      setMenus(updatedMenus)
      setShouldFetchMenusFromFirebase(false)
      return updatedMenus
    } else {
      return menus
    }
  }

  const getPage = (page: any) => {
    switch (page) {
      case "fmb-create-menu":
        return (
          <CreateMenu
            setPage={setPage}
            refetchMenus={setShouldFetchMenusFromFirebase}
          />
        )
      case "fmb-manage-menus":
        return (
          <ManageMenus
            getMenus={getMenus}
            refetchMenus={setShouldFetchMenusFromFirebase}
            setMenusInAdminComp={setMenus}
          />
        )
      case "fmb-view-submissions":
        return <ViewSubmissions />
      case "fmb-manage-enrollments":
        return <ManageEnrollments />
      case "fmb-make-selections":
        return <MakeSelections />
      case "fmb-create-labels":
        return <CreateLabels />
      case "users-manage-accounts":
        return <ManageAccounts />
      case "users-add-admin-user":
        return <AddAdminUser setPage={setPage} />
      case "users-export-users":
        return <ExportUsers />
      case "users-export-families":
        return <ExportFamilies />
      case "links-rsvp":
        return <RsvpLink />

      default:
        return (
          <Alert
            type="info"
            message="Welcome to the Admin Panel"
            style={{ textAlign: "center", fontSize: "1.3rem" }}
          />
        )
    }
  }

  return (
    <AdminWrapper>
      <Row>
        <Col style={{ marginBottom: "-1.5rem" }} lg={3}>
          <div className="header" style={{ textAlign: "center" }}>
            <h2>Admin Panel</h2>
          </div>
          <Divider className="divider-header-content" />
          <AdminMenu
            handleChangePageDesktop={handleChangePageDesktop}
            handleChangePageMobile={handleChangePageMobile}
            currMenuItem={page}
          />
        </Col>
        <Col className="page-content" lg={9}>
          {getPage(page)}
        </Col>
      </Row>
    </AdminWrapper>
  )
}

const AdminWrapper = styled.div`
  .divider-header-content {
    margin-top: 1rem;
    margin-bottom: 2rem;
    @media only screen and (min-width: 991px) {
      display: none;
    }
  }
  .header {
    margin: 1rem;
    margin-bottom: 1rem;
    @media only screen and (min-width: 991px) {
      margin: 1.7rem 0rem 1.7rem 0rem;
      h2 {
        font-size: 1.8rem;
      }
    }
  }

  .page-content {
    @media only screen and (min-width: 991px) {
      margin-top: 1.7rem;
    }
  }

  .ant-menu {
    border-inline-end: none !important;
    background: transparent !important;
  }
  .ant-menu-submenu > .ant-menu {
    background: transparent !important;
  }
`

export default Admin
